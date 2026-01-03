(() => {
    window.___mimicker_page_id = Math.random()+'-'+Math.random()+'-'+Date.now()

    const PATH_SEARCH_TRY_LIMIT = 2000;

    let mimickerEnabled = false;

    const onSettingsChange = () => {
        chrome.storage.local.get({
            extensionEnabled: false,
            activeOnUrlPatterns: [],
            activeOnUrlPrefixes: []
        }).then(res => {
            mimickerEnabled = false;
            if (res.extensionEnabled) {
                for (const urlPattern of res.activeOnUrlPatterns) {
                    const re = new RegExp(urlPattern);
                    if (location.href.match(re)) {
                        mimickerEnabled = true;
                        break;
                    }
                }
                if (!mimickerEnabled) {
                    for (const urlPrefixes of res.activeOnUrlPrefixes) {
                        if (location.href.startsWith(urlPrefixes)) {
                            mimickerEnabled = true;
                            break;
                        }
                    }
                }
            }
        });
    };

    const xpathString = str => {
        const parts = [];
        for (let p of str.split(/(['"])/)) {
            if (p == "'")
                parts.push(`"'"`);
            else if (p == '"')
                parts.push(`'"'`)
            else
                parts.push(`'${p}'`);
        }
        if (parts.length > 1)
            return `concat(${parts.join(', ')})`;
        return parts[0];
    };

    const escapeCSSString = str => {
        return CSS.escape(str);
    };

    const escapeFrameName = str => {
        return str.replace(/[/\\:]/g, s => '\\x' + s.charCodeAt(0).toString(16).padStart(2, '0'));
    };

    const xpathExactlyHits = (xpath, node) => {
        const result = node.ownerDocument.evaluate(xpath, node.ownerDocument);
        let hitNode;
        let count = 0;
        let found = false;
        while (hitNode = result.iterateNext()) {
            ++count;
            if (node !== hitNode)
                break;
            found = true;
            if (count > 1)
                break;
        }
        return count == 1 && found;
    };

    class TooManyTriesError extends Error {
        constructor(msg) {
            super(msg);
        }
    }

    const findShortExactPath = (fromIndex, context) => {
        if (context.tryCount >= context.tryLimit)
            throw new TooManyTriesError("");
        ++context.tryCount;

        if (fromIndex >= context.fullPath.length)
            return context.evaluator(context.forNode, context.candidate);

        for (let cond of context.fullPath[fromIndex].conditions) {
            context.candidate.push(cond);
            const r = findShortExactPath(fromIndex + 1, context);
            if (r)
                return r;
            context.candidate.pop();
        }
        return false;
    };

    const findShortExactPathXPathEvaluator = (forNode, candidate) => {
        const parts = [];
        for (let i = 0;i < candidate.length;++i) {
            if (i > 0 && candidate[i - 1] == '' && candidate[i] == '')
                continue;
            parts.push(candidate[i]);
        }
        const xpath = '/' + parts.join('/');
        if (xpathExactlyHits(xpath, forNode))
            return xpath;
        return null;
    };

    const findUniqueXPathOf = node => {
        const fullPath = [];
        for (let n = node;n;n = n.parentElement) {
            const conditions = [];
            if (n != node)
                conditions.push('');

            const attributeConds = [];
            if (n.textContent) {
                if (n.textContent.length <= 50)
                    attributeConds.push(`[text() = ${xpathString(n.textContent)}]`);
                else
                    attributeConds.push(`[starts-with(text(), ${xpathString(n.textContent.substring(0, 50))})]`);
            }
            for (let attr of n.attributes)
                if (attr.value)
                    attributeConds.push(`[@${attr.name} = ${xpathString(attr.value)}]`);
            attributeConds.sort((a, b) => a.length - b.length);
            let useTagName = n.tagName;
            if (!(n instanceof HTMLElement))
                useTagName = `*[local-name() = ${xpathString(n.tagName)}]`;
            conditions.push(useTagName);
            for (let cond of attributeConds)
                if (cond.length < 50)
                    conditions.push(useTagName + cond);

            if (n.parentElement) {
                const result = n.ownerDocument.evaluate(
                    useTagName, 
                    n.parentElement
                );
                let foundAtIndex = -1, countAtLeast = 0;
                for (let atIndex = 1, s;s = result.iterateNext();++atIndex) {
                    if (s === n)
                        foundAtIndex = atIndex;
                    ++countAtLeast;
                    if (countAtLeast > 1 && foundAtIndex > 0)
                        break;
                }
                if (foundAtIndex > 0)
                    if (countAtLeast == 1)
                        conditions.push(`${useTagName}`);
                    else
                        conditions.push(`${useTagName}[${foundAtIndex}]`);
            }
            fullPath.push({
                conditions: conditions
            });
        }
        fullPath.reverse();
        const context = {
            forNode: node,
            fullPath: fullPath,
            candidate: [],
            tryCount: 0,
            tryLimit: PATH_SEARCH_TRY_LIMIT,
            evaluator: findShortExactPathXPathEvaluator
        };
        try {
            return findShortExactPath(0, context);
        } catch (e) {
            if (e instanceof TooManyTriesError) {
                for (let part of fullPath) {
                    part.conditions.splice(0, part.conditions.length - 1);
                }
                context.tryCount = 0;
                context.candidate.splice(0);
                return findShortExactPath(0, context);
            }
        }
    };

    const findShortExactPathCSSSelectorEvaluator = (forNode, candidate) => {
        const parts = [];
        for (let i = 0;i < candidate.length;++i) {
            if (i > 0 && candidate[i - 1] == '' && candidate[i] == '')
                continue;
            if (parts.length > 0 && candidate[i] == '')
                parts.push('>');
            if (candidate[i] != '')
                parts.push(candidate[i]);
        }
        const cssSelector = parts.join(' ');
        try {
            const selected = forNode.ownerDocument.querySelectorAll(cssSelector);
            if (selected.length == 1 && selected[0] === forNode)
                return cssSelector;
        } catch (e) {
            console.log(e);
        }
        return null;
    };

    const findUniqueCSSSelectorOf = node => {
        const fullPath = [];
        for (let n = node;n;n = n.parentElement) {
            const conditions = [];
            if (n != node)
                conditions.push('');

            const attributeConds = [];
            for (let attr of n.attributes)
                if (!['style', 'class'].includes(attr.name) && attr.value) {
                    attributeConds.push(`[${attr.name} = "${escapeCSSString(attr.value)}"]`);
                }

            for (let ci = 0;ci < n.classList.length;++ci)
                attributeConds.push(`.${n.classList[ci]}`);
            attributeConds.sort((a, b) => a.length - b.length);

            conditions.push(n.tagName, ...attributeConds);
            for (let cond of attributeConds)
                conditions.push(n.tagName + cond);

            if (n.parentElement) {
                let atN = 0;
                let se = n.parentElement.firstElementChild;
                for (;se;se = se.nextElementSibling) {
                    ++atN;
                    if (n === se)
                        break;
                }
                if (atN > 0)
                    conditions.push(`${n.tagName}:nth-child(${atN})`);
            }

            fullPath.push({
                conditions: conditions
            });
        }
        fullPath.reverse();
        const context = {
            forNode: node,
            fullPath: fullPath,
            candidate: [],
            tryCount: 0,
            tryLimit: PATH_SEARCH_TRY_LIMIT,
            evaluator: findShortExactPathCSSSelectorEvaluator
        };
        try {
            return findShortExactPath(0, context);
        } catch (e) {
            if (e instanceof TooManyTriesError) {
                for (let part of fullPath) {
                    part.conditions.splice(0, part.conditions.length - 1);
                }
                context.tryCount = 0;
                context.candidate.splice(0);
                return findShortExactPath(0, context);
            }
        }
    };

    const findUniqueTextOf = node => {
        if (!node.textContent)
            return false;
        xpath = `//*[text() = ${xpathString(node.textContent)}]`;
        if (xpathExactlyHits(xpath, node))
            return node.textContent;
        return false;
    };

    const messageHandlerMap = {
        'notify-command-update': (message, sender, sendResponse) => {
            sendResponse({status: "OK"});
        },
        'notify-settings-change': (message, sender, sendResponse) => {
            onSettingsChange();
        }
    };

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        const handler = messageHandlerMap[message.action];
        if (typeof handler == 'function') {
            handler(message, sender, sendResponse);
        }
    });

    const getFramePath = node => {
        if (node == null)
            return;

        let parentFrame = (node instanceof Window ? node : node.ownerDocument.defaultView).frameElement;
        const pathParts = [];
        while (parentFrame) {
            const name = parentFrame.getAttribute('name');
            const parentWindow = parentFrame.ownerDocument.defaultView;
            if (name && parentWindow.frames[name].frameElement === parentFrame)
                pathParts.push(escapeFrameName(name));
            else {
                const tagPath = getTagPathInfo(parentFrame);
                const path = tagPath.pathMap[tagPath.preferMethod];
                pathParts.push(`${tagPath.preferMethod}:${escapeFrameName(path)}`)
            }
            parentFrame = parentWindow.frameElement;
        }
        return '/' + pathParts.join('/');
    };

    const getTagPathInfo = node => {
        if (!node)
            return undefined;

        const finders = {
            'XPATH': findUniqueXPathOf,
            'CSS': findUniqueCSSSelectorOf,
            'Text': findUniqueTextOf
        };
        const tagPaths = {};
        let preferMethod = null;
        for (let method in finders) {
            const path = finders[method](node);
            if (path) {
                tagPaths[method] = path;
                if (preferMethod === null || path.length < tagPaths[preferMethod].length)
                    preferMethod = method;
            }
        }
        return {
            preferMethod: preferMethod,
            pathMap: tagPaths,
        }
    }

    const simpleFieldsOnly = obj => {
        const clean = {}
        for (let k in obj) {
            if (['object', 'function'].includes(typeof obj[k]))
                continue;
            clean[k] = obj[k];
        }
        return clean;
    };

    const buildEventUnit = e => {
        const windowFromTag = e.target ?? document.body;
        const windowName = windowFromTag ? windowFromTag.ownerDocument.defaultView.name : '';
        const eu = {
            eventData: simpleFieldsOnly(e),
            tagData: simpleFieldsOnly(e.target),
            pathInfo: getTagPathInfo(e.target),
            framePath: getFramePath(e.target ?? window),
            text: (e.target ?? {}).textContent,
            value: (e.target ?? {}).value,
            checked: (e.target ?? {}).checked,
            windowName: windowName,
        };
        return eu;
    };

    let lastEventUnit = null;
    const onEvent = (e) => {
        if (!mimickerEnabled)
            return;

        e.__mimicker_phase_count = (e.__mimicker_phase_count ?? 0) + 1;
        if (e.__mimicker_phase_count != 1)
            return;

        let thisEventUnit = buildEventUnit(e);
        if (!thisEventUnit.pathInfo.preferMethod && lastEventUnit)
            thisEventUnit.pathInfo = lastEventUnit.pathInfo;
        chrome.runtime.sendMessage({
            action: 'add-event-unit', 
            eventUnit: thisEventUnit
        });
        lastEventUnit = thisEventUnit;
    };

    const installEvents = node => {
        if (!node || !('addEventListener' in node))
            return;

        if (node.___mimicker_action_monitor_installed)
            return;

        node.___mimicker_action_monitor_installed = true;

        for (let eventName of ['click', 'keyup', 'mouseup', 'change', 'contextmenu']) {
            node.addEventListener(eventName, onEvent);
        }
    };

    const checkEnableMonitoring = (withDocument, includeExisting) => {
        if (withDocument.___mimicker_action_monitor_installed)
            return;

        const observer = new MutationObserver(records => {
            for (let record of records) {
                for (let ni = 0;ni < record.addedNodes.length;++ni) {
                    const node = record.addedNodes[ni];
                    installEvents(node);

                    if (node.tagName == 'IFRAME') {
                        try {
                            installEvents(node.contentDocument, true);
                        } catch (e) {
                            if (!(e instanceof SecurityError))
                                throw e;
                        }
                    }
                }
            }
        });

        observer.observe(withDocument, {subtree: true, childList: true});

        if (includeExisting) {
            const all = withDocument.querySelector('*');
            for (let i = 0;i < all.length;++i) {
                installEvents(all[i]);
                if (all[i].tagName == 'IFRAME') {
                    checkEnableMonitoring(all[i], true);
                }
            }
        }
    };

    setTimeout(() => {
        chrome.runtime.sendMessage({
            action: 'add-event-unit', 
            eventUnit: buildEventUnit({
                type: '*pageload'
            })
        });
    }, 1);

    checkEnableMonitoring(document);
    onSettingsChange();
})();