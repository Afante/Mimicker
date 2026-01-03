import {translate} from "../translations/command-translator.js";

let suppressAutoScrollCount = 0;
let modalDialogYesCallback = null;
let modalDialogNoCallback = null;

let lastContextMenuOnCommandUnit = null;

const prepareCommandMenuitems = (commandUnit, dryRun = false) => {
    let availableMenuitemCount = 0;
    ['CSS', 'XPATH', 'Text'].forEach(v => {
        const domMenuitem = document.querySelector(`.command-menuitem.prefer-${v}`);
        if (!dryRun)
            domMenuitem.classList.remove(`${v}-available`);
        if (v in ((commandUnit.pathInfo ?? {}).pathMap ?? {})) {
            if (!dryRun)
                domMenuitem.classList.add(`${v}-available`);
            ++availableMenuitemCount;
        }
    });
    if (['prepareForPageLoad', 'confirmPageLoad'].includes(commandUnit.commandId)) {
        if (!dryRun)
            document.querySelector(`.command-menuitem.ignore-page-transition`).classList.add('ignore-page-transition-available');
        ++availableMenuitemCount;
    }
    else if (!dryRun)
        document.querySelector(`.command-menuitem.ignore-page-transition`).classList.remove('ignore-page-transition-available');
    return availableMenuitemCount;
};

const showCommandMenu = (commandUnit, event) => {
    const domCommandMenu = document.querySelector('.command-menu');

    const availableMenuitemCount = prepareCommandMenuitems(commandUnit);
    if (availableMenuitemCount > 0) {
        domCommandMenu.classList.add('showable');
        setTimeout(() => {
            const menuRect = domCommandMenu.getBoundingClientRect();
            domCommandMenu.style.left = event.clientX + 'px';
            domCommandMenu.style.top = event.clientY + 'px';
            domCommandMenu.style.bottom = '';
            domCommandMenu.style.right = '';
            if (event.clientX + menuRect.width > document.body.clientWidth) {
                domCommandMenu.style.left = '';
                domCommandMenu.style.right = '0';
            }
            if (event.clientY + menuRect.height > document.body.clientHeight) {
                domCommandMenu.style.top = '';
                domCommandMenu.style.bottom = '0';
            }
            if (menuRect.width > document.body.clientWidth) {
                domCommandMenu.style.left = '0';
                domCommandMenu.style.right = '';
            }
            if (menuRect.height > document.body.clientHeigt) {
                domCommandMenu.style.top = '0';
                domCommandMenu.style.bottom = '';
            }
            lastContextMenuOnCommandUnit = commandUnit;
            domCommandMenu.classList.add('shown');
        }, 20);
    }
};

const updateCommandList = () => {
    return new Promise(resolve =>
        chrome.runtime.sendMessage({action: 'get-commands'}).then(res => {
            const domRowTemplate = document.querySelector("#command-row-template");
            const domCommandList = document.querySelector('.command-list');
            const domCommandRows = domCommandList.querySelectorAll('.command-row');
            const domHolder = document.createElement('DIV');
            const commandUnits = res.commandUnits;
            for (let cui = 0;cui < commandUnits.length;++cui) {
                const commandUnit = commandUnits[cui];
                let domCommandRow;
                if (cui < domCommandRows.length)
                    domCommandRow = domCommandRows[cui];
                else {
                    domHolder.innerHTML = domRowTemplate.innerHTML;
                    domCommandRow =  domHolder.firstElementChild;
                    domCommandList.append(domCommandRow);
                    domCommandRow.querySelector('.delete-command').addEventListener('click', () => {
                        const euIndexesStr = domCommandRow.getAttribute('euIndexes');
                        const euIndexes = euIndexesStr.split(',').map(v => parseInt(v, 10))
                        chrome.runtime.sendMessage({
                            action: 'delete-event-units',
                            euIndexes: euIndexes
                        });
                        ++suppressAutoScrollCount;
                    });
                }
                domCommandRow.querySelector('.numbering').textContent = cui + 1;
                domCommandRow.querySelector('.command-text').textContent = translate(commandUnit);
                domCommandRow.setAttribute('euIndexes', commandUnit.euIndexes.join(','));
                if (commandUnit.isDependent)
                    domCommandRow.classList.add('dependent');
                else
                    domCommandRow.classList.remove('dependent');
                domCommandRow.addEventListener('contextmenu', e => {
                    e.preventDefault();
                    e.stopPropagation();
                    showCommandMenu(commandUnit, e);
                });
                domCommandRow.querySelector('.right-click-command').addEventListener('click', e => {
                    setTimeout(() => showCommandMenu(commandUnit, e), 20);
                });
                if (prepareCommandMenuitems(commandUnit, true) > 0)
                    domCommandRow.classList.add('commandmenu-available');
                else 
                    domCommandRow.classList.remove('commandmenu-available');
            }
            for (let cui = commandUnits.length;cui < domCommandRows.length;++cui)
                domCommandRows[cui].remove();
            resolve();
        })
    );
};

const messageHandlers = {
    'notify-command-update': (message, sender, sendResponse) => {
        const p = updateCommandList();
        if (suppressAutoScrollCount <= 0)
            p.then(() => window.scrollTo({top: document.documentElement.scrollHeight, behavior: 'smooth'}));
        else
            --suppressAutoScrollCount;
    }
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action in messageHandlers) {
        messageHandlers[message.action](message, sender, sendResponse);
    }
});

const closeDialog = () => {
    const domPanelDialog = document.querySelector('.panel-dialog');
    for (const domFrame of document.querySelectorAll('.dialog-frame')) {
        domFrame.classList.remove('shown');
    }
    domPanelDialog.classList.remove('show');
}

const openDialog = frameCSSSelector => {
    const domPanelDialog = document.querySelector('.panel-dialog');
    for (const domFrame of document.querySelectorAll('.dialog-frame')) {
        domFrame.classList.remove('shown');
    }
    document.querySelector(frameCSSSelector).classList.add('shown');
    domPanelDialog.classList.add('show');
};

document.querySelector('.purge-button').addEventListener('click', () => {
    modalDialogYesCallback = () => {
        chrome.runtime.sendMessage({
            action: 'clear-event-units'
        });
    };
    modalDialogNoCallback = null;
    document.querySelector('.dialog-message').setAttribute('translation', 'Purge All?');
    openDialog('.confirm-frame');
});

document.querySelector('.panel-dialog .yes-button').addEventListener('click', () => {
    if (typeof modalDialogYesCallback == 'function')
        modalDialogYesCallback();
    document.querySelector('.panel-dialog').classList.remove('show');
    document.querySelector('.confirm-frame').classList.remove('shown');
});

document.querySelector('.panel-dialog .no-button').addEventListener('click', () => {
    if (typeof modalDialogNoCallback == 'function')
        modalDialogNoCallback();
    document.querySelector('.panel-dialog').classList.remove('show');
    document.querySelector('.confirm-frame').classList.remove('shown');
});

let notification_count = 0;
const addNotification = (domMessage, timeout = 1000) => {
    if (typeof domMessage == 'string') {
        const text = domMessage;
        domMessage = document.createElement('DIV');
        domMessage.classList.add('message');
        domMessage.textContent = text;
    }

    const domNotificationPanel = document.querySelector('.notification-panel');
    domNotificationPanel.append(domMessage);
    domNotificationPanel.classList.add('shown');
    domNotificationPanel.classList.remove('fading');
    const for_nc = ++notification_count;
    setTimeout(() => hideNotifications(for_nc, domMessage), timeout);
};

const hideNotifications = (for_nc, domMessageOnly = null) => {
    if (for_nc == notification_count) {
        const domNotificationPanel = document.querySelector('.notification-panel');
        domNotificationPanel.classList.add('fading');
        setTimeout(() => {
            if (for_nc == notification_count) {
                domNotificationPanel.classList.remove('shown', 'fading');
                if (domMessageOnly)
                    domMessageOnly.remove();
                else
                    while (domNotificationPanel.firstChild)
                        domNotificationPanel.removeChild(domNotificationPanel.firstChild);
            }
        }, 500);
    }
}

document.querySelector('.notification-panel').addEventListener('click', () => {
    hideNotifications(++notification_count);
});

document.querySelector('.copy-button').addEventListener('click', () => {
    chrome.runtime.sendMessage({
        action: 'get-commands'
    }).then(res => {
        const commandUnits = res.commandUnits;
        const texts = [];
        for (const cu of commandUnits)
            texts.push(translate(cu));

        let message;
        try {
            navigator.clipboard.writeText(texts.join('\n'));
            message = 'Copied to clipboard.';
        } catch (e) {
            message = 'Failed to copy to clipboard.';
        }
        addNotification(message);
    });
});

document.querySelector('.download-button').addEventListener('click', () => {
    chrome.runtime.sendMessage({
        action: 'get-commands'
    }).then(res => {
        const commandUnits = res.commandUnits;
        const texts = [];
        for (const cu of commandUnits)
            texts.push(translate(cu));

        const blob = new Blob([texts.join('\n')], {type: 'text/plain'});
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('A');
        a.download = 'mimicker-commands-' + (new Date()).toISOString().replace(/[T:.]/g, '-') + '.txt';
        a.href = blobUrl;
        a.style.zIndex = '-999';
        a.style.position = 'fixed';
        a.style.left = '-999px';
        a.style.top = '-999px';
        document.body.appendChild(a);
        a.click();

        setTimeout(() => {
            URL.revokeObjectURL(blobUrl);
            a.remove();
        }, 200);
    });
});

document.querySelector('.gear-button').addEventListener('click', () => {
    document.querySelector('.panel-dialog').classList.add('show');
    document.querySelector('.settings-frame').classList.add('shown');

    chrome.storage.local.get({
        extensionEnabled: false, 
        preferTextMethod: true,
        activeOnUrlPatterns: [],
        activeOnUrlPrefixes: []
    }).then(res => {
        document.querySelector('#radio-status-enabled').checked = res.extensionEnabled;
        document.querySelector('#radio-status-disabled').checked = !res.extensionEnabled;
        document.querySelector('#enabled-url-patterns').value = res.activeOnUrlPatterns.join('\n');
        document.querySelector('#enabled-url-prefixes').value = res.activeOnUrlPrefixes.join('\n');
        document.querySelector('#prefer-text-method').checked = res.preferTextMethod;
    });
});

document.querySelector('.settings-frame .close-settings').addEventListener('click', () => {
    document.querySelector('.panel-dialog').classList.remove('show');
    document.querySelector('.settings-frame').classList.remove('shown');
});

document.querySelector('.save-settings').addEventListener('click', e => {
    let everyThingOK = true;

    const patternTexts = document.querySelector('#enabled-url-patterns').value;
    const patternLines = patternTexts.split(/\n/);
    const validPatterns = [];
    let badLines = [];
    for (let line of patternLines) {
        const trimmed = line.replace('^\s+|\s+$', '');
        if (trimmed == '')
            continue;

        try {
            new RegExp(trimmed);
            validPatterns.push(trimmed);
        } catch (e) {
            badLines.push(trimmed);
        }
    }

    const prefixesTexts = document.querySelector('#enabled-url-prefixes').value;
    const prefixesLines = prefixesTexts.split(/\n/);
    const validPrefixes = [];
    for (const line of prefixesLines) {
        const trimmed = line.replace(/^\s+|\s+$/, '');
        if (trimmed == '')
            continue;
        validPrefixes.push(trimmed);
    }

    if (badLines.length > 0) {
        addNotification("The following lines are invalid regular expressions:");
        for (const badLine of badLines) {
            addNotification(badLine, 10000);
        }
        everyThingOK = false;
    }

    if (everyThingOK) {
        Promise.all([
            chrome.storage.local.set({
                extensionEnabled: document.querySelector('#radio-status-enabled').checked
            }),
            chrome.storage.local.set({
                activeOnUrlPatterns: validPatterns,
                activeOnUrlPrefixes: validPrefixes,
                defaultPreferredMethod: document.querySelector('#prefer-text-method').checked ? 'Text' : 'shortest'
            })
        ]).then(() => {
            chrome.tabs.query({}).then(tabs => {
                tabs.forEach(tab => chrome.tabs.sendMessage(tab.id, {
                    action: 'notify-settings-change',
                }).catch(e => {}));
            });
            chrome.runtime.sendMessage({action: 'notify-settings-change'});
        });
        document.querySelector('.panel-dialog').classList.remove('show');
        document.querySelector('.settings-frame').classList.remove('shown');
    }
});

document.body.addEventListener('click', () => {
    const domCommandMenu = document.querySelector('.command-menu');
    domCommandMenu.classList.remove('showable');
    domCommandMenu.classList.remove('shown');
});

document.querySelector('.command-menuitem.prefer-CSS').addEventListener('click', e => {
    chrome.runtime.sendMessage({
        action: 'update-events-prefer-methods',
        preferMethod: 'CSS',
        euIndexes: lastContextMenuOnCommandUnit.euIndexes
    });
});

document.querySelector('.command-menuitem.prefer-XPATH').addEventListener('click', e => {
    chrome.runtime.sendMessage({
        action: 'update-events-prefer-methods',
        preferMethod: 'XPATH',
        euIndexes: lastContextMenuOnCommandUnit.euIndexes
    });
});

document.querySelector('.command-menuitem.prefer-Text').addEventListener('click', e => {
    chrome.runtime.sendMessage({
        action: 'update-events-prefer-methods',
        preferMethod: 'Text',
        euIndexes: lastContextMenuOnCommandUnit.euIndexes
    });
});

document.querySelector('.ignore-page-transition').addEventListener('click', () => {
    chrome.runtime.sendMessage({
        action: 'remove-following-pageloads',
        euIndexes: lastContextMenuOnCommandUnit.euIndexes
    });
});

updateCommandList();
