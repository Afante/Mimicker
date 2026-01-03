(() => {
    let panelWindow = null;
    chrome.action.onClicked.addListener(tab => {
        if (panelWindow) {
            chrome.windows.update(panelWindow.id, {focused: true});
        }
        else {
            chrome.windows.create({
                focused: true,
                width: 800,
                height: 600,
                type: 'panel',
                url: chrome.runtime.getURL("dialogs/panel.html")
            }).then(win => panelWindow = win);
        }
    });
    chrome.windows.onRemoved.addListener(winId => {
        if (panelWindow?.id === winId)
            panelWindow = null;
    });

    const unescapeFrameName = str => {
        return str.replace(/\\x[0-9a-z][0-9a-z]/g, s => {
            return String.fromCharCode(parseInt(s.substring(2), 16))
        });
    };

    const nonTextInputTypes = [
        'checkbox', 'radio', 'button', 'submit', 
        'reset', 'file', 'hidden', 'image'
    ];

    const eventUnitList = [];
    let lastContextEventUnit = null;

    const notifyPanelWindow = message => {
        if (panelWindow) {
            chrome.tabs.query({windowId: panelWindow.id}).then(tabs => {
                tabs.forEach(tab => chrome.tabs.sendMessage(tab.id, message).catch(() => {}));
            });
        }
    };

    class CommandUnit {
        constructor(commandId, args, euIndexes, opts = {}) {
            this.commandId = commandId;
            this.args = args;
            this.euIndexes = euIndexes instanceof Array ? euIndexes : [euIndexes];
            this.preferMethod = 'shortest';
            this.isDependent = opts.isDependent ?? false;
            this.pathInfo = opts.pathInfo ?? null;
        }

        addEuIndexes(otherEuIndexes) {
            this.euIndexes.push(...(otherEuIndexes instanceof Array ? otherEuIndexes : [otherEuIndexes]));
            return this;
        }

        minEuIndex() {
            return Math.min(...this.euIndexes);
        }

        maxEuIndex() {
            return Math.max(...this.euIndexes);
        }
    }

    let defaultPreferredMethod = 'shortest';
    const onSettingsChange = () => {
        chrome.storage.local.get({
            defaultPreferredMethod: 'shortest'
        }).then(res => {
            defaultPreferredMethod = res.defaultPreferredMethod;
        });
    };

    const commandUnits = [];

    const selectPath = (pathInfo, suggestMethod) => {
        if (suggestMethod in pathInfo.pathMap)
            return [suggestMethod, pathInfo.pathMap[suggestMethod]];
        return [pathInfo.preferMethod, pathInfo.pathMap[pathInfo.preferMethod]]
    };

    const isSubFrame = (args) => {
        const pfp = args.parentFramePath.split('/');
        const sfp = args.subFramePath.split('/');
        for (let pi = 0, si = 0;pi < pfp.length && si < sfp.length;++pi, ++si) {
            if (pfp[pi] != sfp[si])
                return false;
        }
        if (args.inclusive ?? true)
            return pfp.length <= sfp.length;
        return pfp.length < sfp.length;
    };

    const updateCommandsCompilation = () => {
        let euIndex = commandUnits.length > 0 ? commandUnits[commandUnits.length - 1].minEuIndex() : 0;
        while (commandUnits.length && commandUnits[commandUnits.length - 1].euIndexes.includes(euIndex))
            commandUnits.pop();
        euIndex = commandUnits.length > 0 ? commandUnits[commandUnits.length - 1].maxEuIndex() + 1: 0;

        let lastWindowTabId = null;
        let lastFramePath = '/';
        if (euIndex > 0 && euIndex < eventUnitList.length) {
            lastWindowTabId = eventUnitList[euIndex - 1].windowTabId;
            lastFramePath = eventUnitList[euIndex - 1].framePath;
        }
        const beginAddCommandUnit = () => {
            const unit = eventUnitList[euIndex];
            if (lastWindowTabId !== null && lastWindowTabId != unit.windowTabId) {
                if (commandUnits.length > 0 && commandUnits[commandUnits.length - 1].commandId == 'toTab')
                    commandUnits.pop();
                if (unit.windowName != '')
                    commandUnits.push(new CommandUnit(`toTab`, {name: unit.windowName}, euIndex, {isDependent: true}));
                else
                    commandUnits.push(new CommandUnit(`toFrontTab`, {}, euIndex, {isDependent: true}));
                lastWindowTabId = unit.windowTabId;
                lastFramePath = '/';
            }
            if (lastFramePath != unit.framePath) {
                if (commandUnits.length > 0 && commandUnits[commandUnits.length - 1].commandId == 'toFrame')
                    commandUnits.pop();
                commandUnits.push(new CommandUnit(`toFrame`, {path: unit.framePath}, euIndex, {isDependent: true}));
                lastFramePath = unit.framePath;
            }
        };
        const endAddCommandUnit = () => {};
        const discardableTrailerCommandIds = ['toTab', 'toFrontTab', 'toFrame'];
        const nonPageChangingCommandIds = [...discardableTrailerCommandIds, 'confirmPageLoad'];
        for (;euIndex < eventUnitList.length;++euIndex) {
            const unit = eventUnitList[euIndex];
            const prevUnit = euIndex > 0 ? eventUnitList[euIndex - 1] : null;
            if (unit.eventData.type == '*pageload') {
                if (commandUnits.length > 0 
                    && isSubFrame({
                        parentFramePath: unit.windowTabFrameIdPath, 
                        subFramePath: eventUnitList[Math.max(...commandUnits[commandUnits.length - 1].euIndexes)].windowTabFrameIdPath
                    })
                    && !nonPageChangingCommandIds.includes(commandUnits[commandUnits.length - 1].commandId)) {
                    const prevCommandUnit = commandUnits.pop();
                    prevCommandUnit.addEuIndexes(euIndex);
                    commandUnits.push(new CommandUnit(`prepareForPageLoad`, {}, prevCommandUnit.euIndexes, {isDependent: true}));
                    commandUnits.push(prevCommandUnit);
                    commandUnits.push(new CommandUnit(`confirmPageLoad`, {}, prevCommandUnit.euIndexes, {isDependent: true}));
                }
            }

            switch (unit.eventData.type) {
                case 'click': {
                    const [method, path] = selectPath(unit.pathInfo, unit.preferMethod);
                    if (method) {
                        beginAddCommandUnit();
                        commandUnits.push(new CommandUnit(`clickBy${method}`, {path: path}, euIndex, {pathInfo: unit.pathInfo}));
                        endAddCommandUnit();
                    }
                    break;
                }
                case 'change':
                case 'mouseup':
                case 'keyup': {
                    const [method, path] = selectPath(unit.pathInfo, unit.preferMethod);
                    if (!method)
                        break;
                    beginAddCommandUnit();
                    if (unit.tagData.tagName == 'TEXTAREA' ||
                        unit.tagData.tagName == 'INPUT' && !nonTextInputTypes.includes(unit.tagData.type)) {
                        let lastValue = "";
                        const euIndexes = [];
                        if (commandUnits.length > 0 
                            && commandUnits[commandUnits.length - 1].commandId == `inputIntoBy${method}`
                            && commandUnits[commandUnits.length - 1].args.path == path
                            && unit.windowTabFrameIdPath == prevUnit.windowTabFrameIdPath) {
                            const lastCommandUnit = commandUnits.pop();
                            lastValue = lastCommandUnit.args.value;
                            euIndexes = lastCommandUnit.euIndexes;
                        }

                        if (unit.value != "" || unit.value != lastValue) {
                            euIndexes.push(euIndex);
                            commandUnits.push(new CommandUnit(
                                `inputIntoBy${method}`,
                                {value: unit.value, path: path}, 
                                euIndexes,
                                {pathInfo: unit.pathInfo}
                            ));
                        }
                    }
                    endAddCommandUnit();
                    break;
                }
            }
        }
        while (commandUnits.length) {
            const lastCommandUnit = commandUnits[commandUnits.length - 1];
            if (!discardableTrailerCommandIds.includes(lastCommandUnit.commandId))
                break;
            commandUnits.pop();
        }
    };

    const deleteEventUnits = euIndexesToDelete => {
        const oldList = [...eventUnitList];
        eventUnitList.splice(0);
        for (let eui = 0;eui < oldList.length;++eui) {
            if (euIndexesToDelete.includes(eui))
                continue;
            eventUnitList.push(oldList[eui]);
        }
        const minEuIndexToDelete = Math.min(...euIndexesToDelete)
        while (commandUnits.length > 0) {
            const cu = commandUnits[commandUnits.length - 1];
            if (!cu.euIndexes.some(v => v >= minEuIndexToDelete))
                break;
            commandUnits.pop();
        }
    };

    const getFullFrameIdPath = (sender) => {
        return new Promise((resolve, reject) => {
            const viewIdList = [];
            chrome.webNavigation.getAllFrames({tabId: sender.tab.id}).then(frames => {
                let curFrameId = sender.frameId;
                let curFrame;
                do {
                    viewIdList.push(`f${curFrameId}`);
                    curFrame = frames.find(frame => frame.frameId == curFrameId);
                    if (!curFrame)
                        break;
                    curFrameId = curFrame.parentFrameId;
                } while (curFrame.parentFrameId != -1);
                viewIdList.reverse();
                resolve(viewIdList.join('/'));
            });
        });
    };

    const messageHandlerMap = {
        'heart-beat': (message, sender, sendResponse) => {
            sendResponse({"status": "OK"});
        },
        'add-event-unit': (message, sender, sendResponse) => {
            message.eventUnit.tabId = sender.tab.id;
            message.eventUnit.windowId = sender.tab.windowId;
            message.eventUnit.windowTabId = sender.tab.windowId + ':' + sender.tab.id;
            message.eventUnit.windowTabFramePath = message.eventUnit.windowTabId + ':' + message.eventUnit.framePath;
            message.eventUnit.preferMethod = defaultPreferredMethod;
            if (message.eventUnit.eventData.type == 'contextmenu')
                lastContextEventUnit = message.eventUnit;
            sendResponse({"status": "OK"});
            getFullFrameIdPath(sender).then(frameIdPath => {
                message.eventUnit.windowTabFrameIdPath = message.eventUnit.windowTabId + ':' + frameIdPath;
                eventUnitList.push(message.eventUnit);
                updateCommandsCompilation();
                notifyPanelWindow({action: 'notify-command-update'});
            });
        },
        'delete-event-units': (message, sender, sendResponse) => {
            deleteEventUnits(message.euIndexes);
            sendResponse({"status": "OK"});
            updateCommandsCompilation();
            notifyPanelWindow({action: 'notify-command-update'});
        },
        'update-events-prefer-methods': (message, sender, sendResponse) => {
            const euIndexesToUpdate = message.euIndexes;
            for (let eui = 0;eui < eventUnitList.length;++eui) {
                if (euIndexesToUpdate.includes(eui)) {
                    eventUnitList[eui].preferMethod = message.preferMethod;
                }
            }
            const minEuIndexToUpdate = Math.min(...euIndexesToUpdate)
            while (commandUnits.length > 0) {
                const cu = commandUnits[commandUnits.length - 1];
                if (!cu.euIndexes.some(v => v >= minEuIndexToUpdate))
                    break;
                commandUnits.pop();
            }
            sendResponse({"status": "OK"});
            updateCommandsCompilation();
            notifyPanelWindow({action: 'notify-command-update'});
        },
        'remove-following-pageloads': (message, sender, sendResponse) => {
            const centerEuIndexes = message.euIndexes;
            const minEuIndex = Math.min(...centerEuIndexes);
            const maxEuIndex = Math.max(...centerEuIndexes);
            const euIndexesToDelete = [];
            for (let eui = minEuIndex;eui < eventUnitList.length;++eui) {
                if (eventUnitList[eui].eventData.type == '*pageload')
                    euIndexesToDelete.push(eui);
                else if (eui > maxEuIndex)
                    break;
            }
            deleteEventUnits(euIndexesToDelete);
            sendResponse({"status": "OK"});
            updateCommandsCompilation();
            notifyPanelWindow({action: 'notify-command-update'});
        },
        'clear-event-units': (message, sender, sendResponse) => {
            eventUnitList.splice(0);
            commandUnits.splice(0);
            sendResponse({"status": "OK"});
            updateCommandsCompilation();
            notifyPanelWindow({action: 'notify-command-update'});
        },
        'get-commands': (message, sender, sendResponse) => {
            sendResponse({
                "commandUnits": commandUnits
            });
        },
        'notify-settings-change': (message, sender, sendResponse) => {
            onSettingsChange();
        },
        'who-am-i': (message, sender, sendResponse) => {
            sendResponse({
                you: sender
            });
        }
    };

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        const handler = messageHandlerMap[message.action];
        if (typeof handler == 'function') {
            handler(message, sender, sendResponse);
        }
    });

    chrome.tabs.onActivated.addListener(() => chrome.action.enable());
    chrome.tabs.onCreated.addListener(() => chrome.action.enable());

    chrome.alarms.create('keepAlive', { periodInMinutes: 0.1 });
    chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === 'keepAlive') {
            /// ...
        }
    });

    onSettingsChange();
})();