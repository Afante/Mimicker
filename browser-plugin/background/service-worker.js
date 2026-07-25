let panelWindow = null;

const invokePanelWindow = (opts) => {
    if (panelWindow) {
        if (opts?.focused)
            return chrome.windows.update(panelWindow.id, {focused: true});
        return Promise.resolve(panelWindow);
    }
    else {
        return new Promise((resolve, reject) => {
            chrome.windows.create({
                focused: !!opts?.focused,
                width: 800,
                height: 600,
                left: 0,
                top: 0,
                type: 'panel',
                url: chrome.runtime.getURL("dialogs/panel.html")
            }).then(win => {
                panelWindow = win;
                resolve(win);
            }).catch(e => reject(e));
        });
    }
};

chrome.action.onClicked.addListener(() => invokePanelWindow({focused: true}));
chrome.windows.onRemoved.addListener(winId => {
    if (panelWindow?.id === winId)
        panelWindow = null;
});

const unescapeFrameName = str => {
    return str.replace(/\\x[0-9a-z][0-9a-z]/g, s => {
        return String.fromCharCode(parseInt(s.substring(2), 16))
    });
};

const eventUnitList = [];

const notifyPanelWindow = (message) => {
    return new Promise((resolve, reject) => {
        if (panelWindow) {
            const panelUrl = panelWindow.tabs[0].url || panelWindow.tabs[0].pendingUrl;
            // Query by URL for facilitating automated testing.
            chrome.tabs.query({url: panelUrl}).then(tabs => {
                tabs.forEach(tab => chrome.tabs.sendMessage(tab.id, message).then(res => {
                    resolve(res);
                }).catch(e => reject(e)));
            });
        }
        else {
            reject();
        }
    });
};

const waitForPanelReady = () => {
    return new Promise((resolve, reject) => {
        const intervalId = setInterval(() => {
            if (!panelWindow) {
                clearInterval(intervalId);
                reject();
            }
            else {
                notifyPanelWindow({action: 'check-panel-ready'}).then(res => {
                    if (res && res.status == 'OK') {
                        clearInterval(intervalId);
                        resolve();
                    }
                }).catch(() => {});
            }
        }, 25);
    });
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

const pathsEqual = (pathInfoA, pathInfoB) => {
    const allMethods = [...Object.keys(pathInfoA.pathMap), ...Object.keys(pathInfoB.pathMap)];
    const uniqueMethodMap = {};
    allMethods.forEach(m => uniqueMethodMap[m] = 1);
    for (const method in uniqueMethodMap) {
        if (pathInfoA.pathMap[method] !== pathInfoB.pathMap[method])
            return false;
    }
    return true;
}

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
    const commandUnitCountBefore = commandUnits.length;
    let euIndex = commandUnits.length > 0 ? commandUnits.at(-1).minEuIndex() : 0;
    while (commandUnits.length && commandUnits.at(-1).euIndexes.includes(euIndex))
        commandUnits.pop();
    euIndex = commandUnits.length > 0 ? commandUnits.at(-1).maxEuIndex() + 1: 0;

    let lastWindowTabId = null;
    let lastFramePath = '/';
    if (euIndex > 0 && euIndex < eventUnitList.length) {
        lastWindowTabId = eventUnitList[euIndex - 1].windowTabId;
        lastFramePath = eventUnitList[euIndex - 1].framePath;
    }
    const collectingPendingEuIndexes = () => {
        let nextEuIndex = 0;
        const euIndexes = [];
        if (commandUnits.length > 0 && commandUnits.at(-1).euIndexes.length > 0)
            nextEuIndex = Math.max(...commandUnits.at(-1).euIndexes) + 1;
        for (;nextEuIndex <= euIndex;++nextEuIndex)
            euIndexes.push(nextEuIndex);
        return euIndexes;
    };
    const beginAddCommandUnit = () => {
        const euIndexes = collectingPendingEuIndexes();
        const unit = eventUnitList[euIndex];
        if (lastWindowTabId !== null && lastWindowTabId != unit.windowTabId) {
            if (commandUnits.length > 0 && commandUnits.at(-1).commandId == 'toTab')
                commandUnits.pop();
            if (unit.windowName != '')
                commandUnits.push(new CommandUnit(`toTab`, {name: unit.windowName}, euIndexes, {isDependent: true}));
            else
                commandUnits.push(new CommandUnit(`toFrontTab`, {}, euIndexes, {isDependent: true}));
            lastWindowTabId = unit.windowTabId;
            lastFramePath = '/';
        }
        if (lastFramePath != unit.framePath) {
            if (commandUnits.length > 0 && commandUnits.at(-1).commandId == 'toFrame')
                commandUnits.pop();
            commandUnits.push(new CommandUnit(`toFrame`, {path: unit.framePath}, euIndexes, {isDependent: true}));
            lastFramePath = unit.framePath;
        }
        return euIndexes;
    };
    const endAddCommandUnit = euIndexes => {};
    const discardableTrailerCommandIds = ['toTab', 'toFrontTab', 'toFrame'];
    const nonPageChangingCommandIds = [...discardableTrailerCommandIds, 'confirmPageLoad'];
    for (;euIndex < eventUnitList.length;++euIndex) {
        const unit = eventUnitList[euIndex];
        const prevUnit = euIndex > 0 ? eventUnitList[euIndex - 1] : null;
        if (unit.eventData.type == '*pageload') {
            if (commandUnits.length > 0 
                && isSubFrame({
                    parentFramePath: unit.windowTabFrameIdPath, 
                    subFramePath: eventUnitList[Math.max(...commandUnits.at(-1).euIndexes)].windowTabFrameIdPath
                })
                && !nonPageChangingCommandIds.includes(commandUnits.at(-1).commandId)) {
                /** @type {CommandUnit} */
                const prevCommandUnit = commandUnits.pop();
                prevCommandUnit.addEuIndexes(...collectingPendingEuIndexes());
                commandUnits.push(new CommandUnit(`prepareForPageLoad`, {}, prevCommandUnit.euIndexes, {isDependent: true}));
                commandUnits.push(prevCommandUnit);
                commandUnits.push(new CommandUnit(`confirmPageLoad`, {}, prevCommandUnit.euIndexes, {isDependent: true}));
            }
        }

        switch (unit.eventData.type) {
            case 'click': {
                if (euIndex + 1 < eventUnitList.length && eventUnitList[euIndex + 1].eventData.type == '*resize')
                    break;

                if (euIndex > 1 && eventUnitList[euIndex - 1].eventData.type == 'mouseup' && eventUnitList[euIndex - 2].eventData.type == 'selectionchange') {
                    commandUnits.at(-1).addEuIndexes(euIndex);
                    break;
                }

                const [method, path] = selectPath(unit.pathInfo, unit.preferMethod);
                if (method) {
                    const euIndexes = beginAddCommandUnit();
                    let action = 'click';
                    const args = {path: `${method}:${path}`};
                    if (unit.tagData.tagName == 'INPUT' && ['checkbox', 'radio'].includes(unit.tagData.type)) {
                        if (unit.checked)
                            action = 'check';
                        else
                            action = 'uncheck';
                    }
                    else if (unit.tagData.tagName == 'SELECT') {
                        action = 'choose';
                        args.value = unit.value;
                        if (commandUnits.length > 0
                            && commandUnits[commandUnits.length - 1] instanceof CommandUnit
                            && commandUnits[commandUnits.length - 1].action == 'choose'
                            && commandUnits[commandUnits.length - 1].path == args.path
                        ) {
                            commandUnits.pop();
                        }
                    }
                    commandUnits.push(new CommandUnit(action, args, euIndexes, {pathInfo: unit.pathInfo}));
                    endAddCommandUnit(euIndexes);
                }
                break;
            }
            case 'change':
            case 'mouseup':
            case 'keyup': {
                const [method, path] = selectPath(unit.pathInfo, unit.preferMethod);
                if (!method)
                    break;
                if (unit.editable) {

                    if (euIndex + 1 < eventUnitList.length) {
                        const nextUnit = eventUnitList[euIndex + 1];
                        if (pathsEqual(unit.pathInfo, nextUnit.pathInfo))
                            break;
                    }

                    const euIndexes = beginAddCommandUnit();
                    let lastValue = "";
                    if (commandUnits.length > 0 
                        && commandUnits.at(-1).commandId == `input`
                        && commandUnits.at(-1).args.path == path
                        && unit.windowTabFrameIdPath == prevUnit.windowTabFrameIdPath) {
                        const lastCommandUnit = commandUnits.pop();
                        lastValue = lastCommandUnit.args.value;
                        euIndexes.push(...lastCommandUnit.euIndexes);
                    }

                    if (unit.value != "" || unit.value != lastValue) {
                        euIndexes.push(euIndex);
                        if (unit.htmlValue !== undefined) {
                            commandUnits.push(new CommandUnit(
                                `setProperty`,
                                {propName: 'innerHTML', htmlValue: unit.htmlValue, path: `${method}:${path}`}, 
                                euIndexes,
                                {pathInfo: unit.pathInfo}
                            ));
                        }
                        else {
                            commandUnits.push(new CommandUnit(
                                `input`,
                                {value: unit.value, path: `${method}:${path}`}, 
                                euIndexes,
                                {pathInfo: unit.pathInfo}
                            ));
                        }
                    }
                    endAddCommandUnit(euIndexes);
                }
                break;
            }
            case 'selectionchange': {
                if (euIndex + 1 < eventUnitList.length && eventUnitList[euIndex + 1].eventData.type == 'selectionchange')
                    break;

                const euIndexes = beginAddCommandUnit();
                if (commandUnits.length < 1 || commandUnits.at(-1).commandId != 'clearSelection')
                    commandUnits.push(new CommandUnit(`clearSelection`, {}, euIndexes));
                for (const rangeInfo of unit.rangeInfoList) {
                    const [startMethod, startPath] = selectPath(rangeInfo.start.pathInfo, unit.preferMethod);
                    const [endMethod, endPath] = selectPath(rangeInfo.end.pathInfo, unit.preferMethod);
                    if (pathsEqual(rangeInfo.start.pathInfo, rangeInfo.end.pathInfo) && rangeInfo.start.offset == rangeInfo.end.offset)
                        continue;

                    commandUnits.push(new CommandUnit(
                        `addSelection`,
                        {
                            startPath:   `${startMethod}:${startPath}`,
                            startOffset: `${rangeInfo.start.offset}`,
                            endPath:     `${endMethod}:${endPath}`,
                            endOffset:   `${rangeInfo.end.offset}`,
                        }, 
                        euIndexes
                    ));
                }
                endAddCommandUnit(euIndexes);
                break;
            }
            case '*assert-page-title': {
                const euIndexes = beginAddCommandUnit();
                commandUnits.push(new CommandUnit(
                    `assertPageTitle`,
                    {title: unit.title}, 
                    euIndexes
                ));
                endAddCommandUnit(euIndexes);
                break;
            }
            case '*assert-text-display': {
                const euIndexes = beginAddCommandUnit();
                commandUnits.push(new CommandUnit(
                    `assertTextDisplay`,
                    {text: unit.innerText}, 
                    euIndexes
                ));
                endAddCommandUnit(euIndexes);
                break;
            }
            case '*assert-text-display-of-tag': {
                const [method, path] = selectPath(unit.pathInfo, unit.preferMethod);
                if (!method)
                    break;

                const euIndexes = beginAddCommandUnit();
                commandUnits.push(new CommandUnit(
                    `assertTextDisplay`,
                    {text: unit.innerText, path: `${method}:${path}`}, 
                    euIndexes,
                    {pathInfo: unit.pathInfo}
                ));
                endAddCommandUnit(euIndexes);
                break;
            }
            case '*assert-image-data': {
                const [method, path] = selectPath(unit.pathInfo, unit.preferMethod);
                if (!method)
                    break;

                const euIndexes = beginAddCommandUnit();
                commandUnits.push(new CommandUnit(
                    'assertImageData',
                    {dataURL: unit.dataURL, path: `${method}:${path}`}, 
                    euIndexes,
                    {pathInfo: unit.pathInfo}
                ));
                endAddCommandUnit(euIndexes);
                break;
            }
            case '*assert-image-avail': {
                const [method, path] = selectPath(unit.pathInfo, unit.preferMethod);
                if (!method)
                    break;

                const euIndexes = beginAddCommandUnit();
                commandUnits.push(new CommandUnit(
                    'assertImageAvail',
                    {path: `${method}:${path}`}, 
                    euIndexes,
                    {pathInfo: unit.pathInfo}
                ));
                endAddCommandUnit(euIndexes);
                break;
            }
            case '*assert-image-unavail': {
                const [method, path] = selectPath(unit.pathInfo, unit.preferMethod);
                if (!method)
                    break;

                const euIndexes = beginAddCommandUnit();
                commandUnits.push(new CommandUnit(
                    'assertImageUnavail',
                    {path: `${method}:${path}`}, 
                    euIndexes,
                    {pathInfo: unit.pathInfo}
                ));
                endAddCommandUnit(euIndexes);
                break;
            }
            case '*assert-attr-value': {
                const [method, path] = selectPath(unit.pathInfo, unit.preferMethod);
                if (!method)
                    break;

                const euIndexes = beginAddCommandUnit();
                commandUnits.push(new CommandUnit(
                    `assertAttrValue`,
                    {attrName: unit.attrName, attrValue: unit.attrValue, path: `${method}:${path}`}, 
                    euIndexes,
                    {pathInfo: unit.pathInfo}
                ));
                endAddCommandUnit(euIndexes);
                break;
            }
            case '*resize': {
                const [method, path] = selectPath(unit.pathInfo, unit.preferMethod);
                if (!method)
                    break;

                const euIndexes = beginAddCommandUnit();
                commandUnits.push(new CommandUnit(
                    `resize`,
                    {
                        dWidth: '' + unit.sizeDiff.widthDiff, 
                        dHeight: '' + unit.sizeDiff.heightDiff, 
                        path: `${method}:${path}`
                    }, 
                    euIndexes,
                    {pathInfo: unit.pathInfo}
                ));
                endAddCommandUnit(euIndexes);
                break;
            }
        }
    }
    while (commandUnits.length) {
        const lastCommandUnit = commandUnits.at(-1);
        if (!discardableTrailerCommandIds.includes(lastCommandUnit.commandId))
            break;
        commandUnits.pop();
    }
    return commandUnits.length - commandUnitCountBefore;
};

const deleteEventUnits = euIndexesToDelete => {
    const oldList = [...eventUnitList];
    eventUnitList.splice(0);
    for (let eui = 0;eui < oldList.length;++eui) {
        if (euIndexesToDelete.includes(eui))
            continue;
        eventUnitList.push(oldList[eui]);
    }
    invalidateCommandUnits(Math.min(...euIndexesToDelete));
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

const invalidateCommandUnits = minEuIndex => {
    while (commandUnits.length > 0) {
        const cu = commandUnits.at(-1);
        if (!cu.euIndexes.some(v => v >= minEuIndex))
            break;
        commandUnits.pop();
    }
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
        sendResponse({"status": "OK"});
        getFullFrameIdPath(sender).then(frameIdPath => {
            message.eventUnit.windowTabFrameIdPath = message.eventUnit.windowTabId + ':' + frameIdPath;
            eventUnitList.push(message.eventUnit);
            let promise;
            if (updateCommandsCompilation() > 0)
                promise = invokePanelWindow();
            else
                promise = Promise.resolve();
            promise.then(() => notifyPanelWindow({action: 'notify-command-update'}).catch(() => {}));
        });
    },
    'delete-event-units': (message, sender, sendResponse) => {
        deleteEventUnits(message.euIndexes);
        sendResponse({"status": "OK"});
        updateCommandsCompilation();
        notifyPanelWindow({action: 'notify-command-update'}).catch(() => {});
    },
    'update-events-prefer-methods': (message, sender, sendResponse) => {
        const euIndexesToUpdate = message.euIndexes;
        for (let eui = 0;eui < eventUnitList.length;++eui) {
            if (euIndexesToUpdate.includes(eui)) {
                eventUnitList[eui].preferMethod = message.preferMethod;
            }
        }
        invalidateCommandUnits(Math.min(...euIndexesToUpdate));
        sendResponse({"status": "OK"});
        updateCommandsCompilation();
        notifyPanelWindow({action: 'notify-command-update'}).catch(() => {});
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
        notifyPanelWindow({action: 'notify-command-update'}).catch(() => {});
    },
    'update-events-path-info': (message, sender, sendResponse) => {
        const euIndexesToUpdate = message.euIndexes;
        for (const eui of euIndexesToUpdate) {
            if ('pathInfo' in eventUnitList[eui])
                eventUnitList[eui].pathInfo = message.pathInfo;
            eventUnitList[eui].preferMethod = message.preferMethod;
        }
        invalidateCommandUnits(Math.min(...euIndexesToUpdate));
        sendResponse({"status": "OK"});
        updateCommandsCompilation();
        notifyPanelWindow({action: 'notify-command-update'}).catch(() => {});
    },
    'clear-event-units': (message, sender, sendResponse) => {
        eventUnitList.splice(0);
        commandUnits.splice(0);
        sendResponse({"status": "OK"});
        updateCommandsCompilation();
        notifyPanelWindow({action: 'notify-command-update'}).catch(() => {});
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
    },
    'update-contextmenu': (message, sender, sendResponse) => {
        message.state.from = {
            documentId: sender.documentId,
            frameId: sender.frameId
        };
        rebuildContextMenu(message.state);
    },
    'mimicker-as-disabled': (message, sender, sendResponse) => {
        chrome.contextMenus.removeAll();
    },
    'relay-broadcast-message': (message, sender, sendResponse) => {
        chrome.tabs.query({}).then(tabs => {
            tabs.forEach(tab => {
                chrome.tabs.sendMessage(tab.id, message.message).catch(() => {});
            });
        });
    },
    'report-message': (message, sender, sendResponse) => {
        invokePanelWindow({focused: true}).then(() => {
            notifyPanelWindow({
                action: 'display-message',
                type: message.type,
                messageId: message.messageId
            }).catch(() => {});
        });
    },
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

let lastContextMenuState = null;
const rebuildContextMenu = (state = {enabled: true}) => {
    const menuContexts = ["page", "frame", "selection", "link", "editable", "image", "video", "audio"];
    chrome.contextMenus.removeAll().then(() => {
        if (state.enabled) {
            chrome.contextMenus.create({
                id: 'menu-root',
                title: 'Mimicker',
                contexts: menuContexts
            });

            chrome.contextMenus.create({
                id: 'assert-page-title',
                parentId: 'menu-root',
                title: 'Assert Page Title',
                contexts: menuContexts
            });

            if (state.innerTextAvail) {
                chrome.contextMenus.create({
                    id: 'assert-text-display',
                    parentId: 'menu-root',
                    title: 'Assert Text Display',
                    contexts: menuContexts
                });

                chrome.contextMenus.create({
                    id: 'assert-text-display-of-tag',
                    parentId: 'menu-root',
                    title: 'Assert Text Display of Tag',
                    contexts: menuContexts
                });
            }

            if (state.imageInfoList && state.imageInfoList.length > 0) {
                chrome.contextMenus.create({
                    id: 'image-submenu',
                    parentId: 'menu-root',
                    title: 'Image ...',
                    contexts: menuContexts
                });
                for (let ii = 0;ii < state.imageInfoList.length;++ii) {
                    const info = state.imageInfoList[ii];
                    if (info.isBad) {
                        chrome.contextMenus.create({
                            id: `assert-image-unavail#${ii}`,
                            parentId: 'image-submenu',
                            title: `Assert Unavailable of Image ${ii + 1}`,
                            contexts: menuContexts
                        });
                    }
                    else
                    {
                        chrome.contextMenus.create({
                            id: `assert-image-avail#${ii}`,
                            parentId: 'image-submenu',
                            title: `Assert Available of Image ${ii + 1}`,
                            contexts: menuContexts
                        });
                    }
                    if (info.dataURL) {
                        chrome.contextMenus.create({
                            id: `assert-image-data#${ii}`,
                            parentId: 'image-submenu',
                            title: `Assert Data of Image ${ii + 1}`,
                            contexts: menuContexts
                        });
                    }
                }
            }

            if (state.attrList) {
                chrome.contextMenus.create({
                    id: 'assert-attribute-value',
                    parentId: 'menu-root',
                    title: 'Assert Attribute Value',
                    contexts: menuContexts
                });
            }
        }
        lastContextMenuState = state;
    });
};

chrome.runtime.onInstalled.addListener(rebuildContextMenu);

const menuItemIdToHandler = {
    'assert-page-title': (info, tab) => {
        chrome.tabs.sendMessage(tab.id, {
            action: 'assert-page-title'
        }, lastContextMenuState.from);
    },
    'assert-text-display': (info, tab) => {
        chrome.tabs.sendMessage(tab.id, {
            action: 'assert-text-display'
        }, lastContextMenuState.from);
    },
    'assert-text-display-of-tag': (info, tab) => {
        chrome.tabs.sendMessage(tab.id, {
            action: 'assert-text-display-of-tag'
        }, lastContextMenuState.from);
    },
    'assert-image-data': (info, tab) => {
        const [tmp, imageNo] = info.menuItemId.split('#');
        const imageIdx = parseInt(imageNo, 10);
        const imageInfo = lastContextMenuState.imageInfoList[imageIdx];
        chrome.tabs.sendMessage(tab.id, {
            action: 'assert-image-data',
            imageInfo: imageInfo
        }, lastContextMenuState.from);
    },
    'assert-image-avail': (info, tab) => {
        const [tmp, imageNo] = info.menuItemId.split('#');
        const imageIdx = parseInt(imageNo, 10);
        const imageInfo = lastContextMenuState.imageInfoList[imageIdx];
        chrome.tabs.sendMessage(tab.id, {
            action: 'assert-image-avail',
            imageInfo: imageInfo
        }, lastContextMenuState.from);
    },
    'assert-image-unavail': (info, tab) => {
        const [tmp, imageNo] = info.menuItemId.split('#');
        const imageIdx = parseInt(imageNo, 10);
        const imageInfo = lastContextMenuState.imageInfoList[imageIdx];
        chrome.tabs.sendMessage(tab.id, {
            action: 'assert-image-unavail',
            imageInfo: imageInfo
        }, lastContextMenuState.from);
    },
    'assert-attribute-value': (info, tab) => {
        invokePanelWindow({focused: true}).then(res => {
            if (!res)
                return;

            waitForPanelReady().then(() => {
                notifyPanelWindow({
                    action: 'select-attribute-value-to-assert',
                    contextMenuState: lastContextMenuState,
                    eventUnit: eventUnitList.at(-1)
                }).catch(() => {});
            });
        });
    },
};

chrome.contextMenus.onClicked.addListener((info, tab) => {
    const [menuItemId, tmp] = info.menuItemId.split('#');
    if (menuItemId in menuItemIdToHandler) {
        menuItemIdToHandler[menuItemId](info, tab);
    }
});

onSettingsChange();
