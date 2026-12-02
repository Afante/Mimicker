import {translate, getMessage} from "../translations/command-translator.js";
import {UI_TEXTS} from "./panel-ui-texts.js";

let suppressAutoScrollCount = 0;
let modalDialogYesCallback = null;
let modalDialogNoCallback = null;

let lastContextMenuOnCommandUnit = null;
let lastDomCommandRow = null;

const prepareCommandMenuitems = (commandUnit, domCommandRow, dryRun = false) => {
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

    if (availableMenuitemCount) {
        if (!dryRun)
            document.querySelector('.command-menuitem.change-method').classList.add('change-method-available');
        ++availableMenuitemCount;
    }
    else if (!dryRun)
        document.querySelector('.command-menuitem.change-method').classList.remove('change-method-available');

    if (['prepareForPageLoad', 'waitForPageLoad'].includes(commandUnit.commandId)) {
        if (!dryRun)
            document.querySelector(`.command-menuitem.remove-following-page-transition`).classList.add('remove-following-page-transition-available');
        ++availableMenuitemCount;
    }
    else if (!dryRun)
        document.querySelector(`.command-menuitem.remove-following-page-transition`).classList.remove('remove-following-page-transition-available');

    if (domCommandRow.querySelector('.number-check').checked) {
        if (!dryRun)
            document.querySelector(`.command-menuitem.select-before`).classList.add('select-before-available');
        ++availableMenuitemCount;
    }
    else if (!dryRun)
        document.querySelector(`.command-menuitem.select-before`).classList.remove('select-before-available');

    if (domCommandRow.querySelector('.number-check').checked) {
        if (!dryRun)
            document.querySelector(`.command-menuitem.select-after`).classList.add('select-after-available');
        ++availableMenuitemCount;
    }
    else if (!dryRun)
        document.querySelector(`.command-menuitem.select-after`).classList.remove('select-after-available');

    return availableMenuitemCount;
};

const showCommandMenu = (commandUnit, domCommandRow, event) => {
    const domCommandMenu = document.querySelector('.command-menu');

    const availableMenuitemCount = prepareCommandMenuitems(commandUnit, domCommandRow);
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
            lastDomCommandRow = domCommandRow;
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
                    domCommandRow.querySelector('.command-text').addEventListener('click', e => {
                        domCommandRow.querySelector('.number-text').click();
                    });
                    domCommandRow.addEventListener('contextmenu', e => {
                        e.preventDefault();
                        e.stopPropagation();
                        showCommandMenu(commandUnit, domCommandRow, e);
                    });
                    domCommandRow.querySelector('.right-click-command').addEventListener('click', e => {
                        setTimeout(() => showCommandMenu(commandUnit, domCommandRow, e), 20);
                    });
                }
                domCommandRow.querySelector('.number-check').setAttribute('id', `number-check-${cui + 1}`);
                domCommandRow.querySelector('.number-check').setAttribute('index', `${cui}`);
                domCommandRow.querySelector('.number-text').setAttribute('for', `number-check-${cui + 1}`);
                domCommandRow.querySelector('.number-text').textContent = cui + 1;
                const domCommandText = domCommandRow.querySelector('.command-text');
                domCommandText.textContent = translate(commandUnit);
                if (domCommandText.textContent.length > 300) {
                    const domSize = document.createElement('DIV');
                    if (domCommandText.textContent.length > 8191)
                        domSize.textContent = `<${Math.ceil(domCommandText.textContent.length / 1024.0)}k>`;
                    else 
                        domSize.textContent = `<${domCommandText.textContent.length}>`;
                    domSize.classList.add('right-bottom');
                    domCommandRow.appendChild(domSize);
                }
                domCommandRow.setAttribute('euIndexes', commandUnit.euIndexes.join(','));
                if (commandUnit.isDependent)
                    domCommandRow.classList.add('dependent');
                else
                    domCommandRow.classList.remove('dependent');
                if (prepareCommandMenuitems(commandUnit, domCommandRow, true) > 0)
                    domCommandRow.classList.add('commandmenu-available');
                else 
                    domCommandRow.classList.remove('commandmenu-available');
            }
            for (let cui = commandUnits.length;cui < domCommandRows.length;++cui)
                domCommandRows[cui].remove();
            closeDialog();
            document.querySelector('.download-button').disabled = commandUnits.length == 0;
            resolve();
        })
    );
};

const messageHandlers = {
    'check-panel-ready': (message, sender, sendResponse) => {
        sendResponse({status: "OK"});
    },
    'notify-command-update': (message, sender, sendResponse) => {
        const p = updateCommandList();
        if (suppressAutoScrollCount <= 0)
            p.then(() => window.scrollTo({top: document.documentElement.scrollHeight, behavior: 'smooth'}));
        else
            --suppressAutoScrollCount;
    },
    'select-attribute-value-to-assert': (message, sender, sendResponse) => {
        const contextMenuState = message.contextMenuState;
        const domAttrSelectGrid = document.querySelector('.attribute-select-grid');
        domAttrSelectGrid.textContent = '';
        for (const attr of contextMenuState.attrList) {
            const domName = document.createElement('DT');
            const domValue = document.createElement('DD');
            domName.innerHTML = `<button></button>`;
            domName.querySelector('button').setAttribute('translation', attr.name);
            domName.querySelector('button').setAttribute('attr-name', attr.name);
            domName.querySelector('button').addEventListener('click', e => {
                const attrName = e.target.getAttribute('attr-name');
                const attrValue = document.querySelector(`textarea[attr-name = "${CSS.escape(attrName)}"]`).value;
                const eventUnit = JSON.parse(document.querySelector('#eventUnitCache').value);
                chrome.tabs.sendMessage(eventUnit.tabId, {
                    action: 'assert-attr-value',
                    eventUnit: eventUnit,
                    attrName: attrName,
                    attrValue: attrValue
                });
                closeDialog();
            });
            domValue.innerHTML = `<textarea></textarea>`;
            domValue.querySelector('textarea').setAttribute('attr-name', attr.name);
            domValue.querySelector('textarea').value = attr.value;
            domAttrSelectGrid.appendChild(domName);
            domAttrSelectGrid.appendChild(domValue);
        }
        document.querySelector('#eventUnitCache').value = JSON.stringify(message.eventUnit);
        openDialog('.assert-attr-frame');
        sendResponse({status: "OK"});
    },
    'display-message': (message, sender, sendResponse) => {
        const text = getMessage(message.messageId);
        const domMessage = document.createElement('DIV');
        const opts = {};
        if (message.type) {
            domMessage.classList.add(message.type);
            opts.timeout = 20000;
        }
        domMessage.textContent = text;
        addNotification(domMessage, opts);
    },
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

document.querySelector('.panel-toolbar .purge-button').addEventListener('click', () => {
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
const addNotification = (domMessage, opts = {}) => {
    const timeout = opts.timeout ?? 1000;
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
    const domNotificationPanel = document.querySelector('.notification-panel');
    if (for_nc == notification_count) {
        domNotificationPanel.classList.add('fading');
    }
    setTimeout(() => {
        if (domMessageOnly)
            domMessageOnly.remove();
        else {
            const toDelete = domNotificationPanel.querySelectorAll(':scope > *:not(.close-notification-panel)');
            for (const n of toDelete)
                domNotificationPanel.removeChild(n);
        }
        if (for_nc == notification_count) {
            domNotificationPanel.classList.remove('shown', 'fading');
        }
    }, 500);
}

document.querySelector('.close-notification-panel').addEventListener('click', () => {
    hideNotifications(++notification_count);
});

document.querySelector('.panel-toolbar .copy-button').addEventListener('click', () => {
    let domCheckedNumbers = document.querySelectorAll('.command-list .command-row .number-check:checked');
    if (domCheckedNumbers.length == 0)
        domCheckedNumbers = document.querySelectorAll('.command-list .command-row .number-check');
    chrome.runtime.sendMessage({
        action: 'get-commands'
    }).then(res => {
        const commandUnits = res.commandUnits;
        const texts = [];
        for (const domCN of domCheckedNumbers) {
            texts.push(translate(commandUnits[parseInt(domCN.getAttribute('index'))]));
        }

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

document.querySelector('.panel-toolbar .download-button').addEventListener('click', () => {
    let domCheckedNumbers = document.querySelectorAll('.command-list .command-row .number-check:checked');
    if (domCheckedNumbers.length == 0)
        domCheckedNumbers = document.querySelectorAll('.command-list .command-row .number-check');
    chrome.runtime.sendMessage({
        action: 'get-commands'
    }).then(res => {
        const commandUnits = res.commandUnits;
        const texts = [];
        for (const domCN of domCheckedNumbers) {
            texts.push(translate(commandUnits[parseInt(domCN.getAttribute('index'))]));
        }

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

document.querySelector('.panel-toolbar .gear-button').addEventListener('click', () => {
    document.querySelector('.panel-dialog').classList.add('show');
    document.querySelector('.settings-frame').classList.add('shown');

    chrome.storage.local.get({
        extensionEnabled: false, 
        preferTextMethod: true,
        activeOnUrlPatterns: [
            'file:///.*',
            'http://.*',
            'https://.*',
            'about:blank'
        ],
        activeOnUrlPrefixes: []
    }).then(res => {
        document.querySelector('#radio-status-enabled').checked = res.extensionEnabled;
        document.querySelector('#radio-status-disabled').checked = !res.extensionEnabled;
        document.querySelector('#enabled-url-patterns').value = res.activeOnUrlPatterns.join('\n');
        document.querySelector('#enabled-url-prefixes').value = res.activeOnUrlPrefixes.join('\n');
        document.querySelector('#prefer-text-method').checked = res.preferTextMethod;
    });
});

document.querySelectorAll('.close-settings').forEach(node => node.addEventListener('click', closeDialog));

document.querySelector('.settings-frame .save-settings').addEventListener('click', e => {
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
            addNotification(badLine, {timeout: 10000});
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

document.querySelector('.remove-following-page-transition').addEventListener('click', () => {
    chrome.runtime.sendMessage({
        action: 'remove-following-pageloads',
        euIndexes: lastContextMenuOnCommandUnit.euIndexes
    });
});

document.querySelector('.command-menuitem.change-method').addEventListener('click', () => {
    const pathMap = ((lastContextMenuOnCommandUnit.pathInfo ?? {}).pathMap ?? {});
    const argPath = lastContextMenuOnCommandUnit.args.path;
    const commandPreferMethod = argPath.match(/^([A-Za-z]+):/)[1];
    ['CSS', 'XPATH', 'Text'].forEach(method => {
        document.querySelector(`.method-edit-grid .method-${method}-input`).value = pathMap[method] ?? '';
        document.querySelector(`#method-edit-select-${method}`).checked = method == commandPreferMethod;
    });

    openDialog('.change-method-frame');
});

document.querySelector('.command-menuitem.select-before').addEventListener('click', () => {
    let domRow = lastDomCommandRow.previousElementSibling;
    if (!domRow)
        return;
    const baseChecked = domRow.querySelector('.number-check').checked;
    while (domRow) {
        if (!domRow.classList.contains('command-row'))
            continue;
        if (baseChecked !== domRow.querySelector('.number-check').checked)
            break;
        domRow.querySelector('.number-check').click();
        domRow = domRow.previousElementSibling;
    }
});

document.querySelector('.command-menuitem.select-after').addEventListener('click', () => {
    let domRow = lastDomCommandRow.nextElementSibling;
    if (!domRow)
        return;
    const baseChecked = domRow.querySelector('.number-check').checked;
    while (domRow) {
        if (!domRow.classList.contains('command-row'))
            continue;
        if (baseChecked !== domRow.querySelector('.number-check').checked)
            break;
        domRow.querySelector('.number-check').click();
        domRow = domRow.nextElementSibling;
    }
});

document.querySelector('.change-method-frame .cancel-modified-method').addEventListener('click', closeDialog);
document.querySelector('.change-method-frame .save-modified-method').addEventListener('click', () => {
    const pathMap = lastContextMenuOnCommandUnit.pathInfo.pathMap;
    let preferMethod = null;
    ['CSS', 'XPATH', 'Text'].forEach(method => {
        const value = document.querySelector(`.method-edit-grid .method-${method}-input`).value;
        if (value == '') {
            delete pathMap[method];
        }
        else
            pathMap[method] = value;

        if (document.querySelector(`#method-edit-select-${method}`).checked)
            preferMethod = method;
    });
    if (!(preferMethod in pathMap)) {
        let minLength = -1;
        for (const method in pathMap) {
            if (minLength == -1 || minLength > pathMap[method].length) {
                minLength = pathMap[method].length;
                preferMethod = method;
            }
        }
    }
    chrome.runtime.sendMessage({
        action: 'update-events-path-info',
        euIndexes: lastContextMenuOnCommandUnit.euIndexes, 
        pathInfo: lastContextMenuOnCommandUnit.pathInfo,
        preferMethod: preferMethod
    });
    closeDialog();
});

// Update translations
(() => {
    const langcode = navigator.language.split('-')[0];
    const translatables = document.querySelectorAll('[translation], [title]');
    for (const node of translatables) {
        for (const attrName of ['translation', 'title']) {
            const orig_text = node.getAttribute(attrName);
            const trans_text = (UI_TEXTS[orig_text]??{})[langcode];
            if (trans_text) {
                node.setAttribute(attrName, trans_text);
            }
        }
    }
})();

updateCommandList();
