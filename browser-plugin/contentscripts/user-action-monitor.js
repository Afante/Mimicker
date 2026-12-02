(() => {
    if (location.href.match(/^([^/]+-)?extension:/))
        return;

    window.___mimicker_page_id = Math.random()+'-'+Math.random()+'-'+Date.now()

    const PATH_SEARCH_TRY_LIMIT = 2000;

    const TAG_WITH_INDEX_PENALTY = 50;

    const TEXT_LEN_LIMIT = 50;

    const CONDITION_LEN_LIMIT = 50;

    let mimickerEnabled = false;
    let includeInternalAttributes = false;

    const onSettingsChange = () => {
        return chrome.storage.local.get({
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

    const xpathExactlyHits = (xpath, node, contextNode) => {
        if (!contextNode) {
            contextNode = node.getRootNode();
        }
        const result = contextNode.evaluate(xpath, contextNode);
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

    const listCandidateXPathAnchors = (forNode, atNode, candidateList, atLevel = 1) => {
        if (!atNode.children)
            return;
        if (atLevel > 2)
            return;
        const prefixes = [];
        for (let i = 0;i < atLevel;++ i) {
            prefixes.push('..');
        }
        for (let cn of atNode.children) {
            if (cn == forNode)
                continue;

            const attributeConds = [];
            if (cn.textContent) {
                if (cn.textContent.length <= TEXT_LEN_LIMIT)
                    attributeConds.push(`[text() = ${xpathString(cn.textContent)}]`);
                else
                    attributeConds.push(`[starts-with(text(), ${xpathString(cn.textContent.substring(0, TEXT_LEN_LIMIT))})]`);
            }
            for (let attr of (cn.attributes ?? []))
                if (attr.value && (includeInternalAttributes || attr.name.at(-1) != '_'))
                    attributeConds.push(`[@${attr.name} = ${xpathString(attr.value)}]`);
            for (let ac of attributeConds) {
                if (xpathExactlyHits(`//${cn.tagName}${ac}`, cn, atNode.ownerDocument)) {
                    const subpath = [`${cn.tagName}${ac}`, ...prefixes].join('/');
                    if (!(subpath in candidateList))
                        candidateList.push(subpath);
                }
            }
            listCandidateXPathAnchors(forNode, cn, candidateList, atLevel + 1);
        }
    };

    const findUniqueXPathOf = node => {
        if (node instanceof Document)
            return '/';

        const fullPath = [];
        let backLevel = 0;
        for (let n = node;n;n = n.parentElement, ++ backLevel) {
            const conditions = [];
            if (n != node)
                conditions.push('');

            const attributeConds = [];
            if (n.textContent) {
                if (n.textContent.length <= TEXT_LEN_LIMIT)
                    attributeConds.push(`[text() = ${xpathString(n.textContent)}]`);
                else
                    attributeConds.push(`[starts-with(text(), ${xpathString(n.textContent.substring(0, TEXT_LEN_LIMIT))})]`);
            }
            for (let attr of (n.attributes ?? []))
                if (attr.value && (includeInternalAttributes || attr.name.at(-1) != '_'))
                    attributeConds.push(`[@${attr.name} = ${xpathString(attr.value)}]`);
            let useTagName = n.tagName;
            if (n instanceof Text)
                useTagName = 'text()';
            else if (!(n instanceof HTMLElement))
                useTagName = `*[local-name() = ${xpathString(n.tagName)}]`;
            conditions.push(useTagName);
            for (let cond of attributeConds)
                if (cond.length < CONDITION_LEN_LIMIT)
                    conditions.push(useTagName + cond);

            if (backLevel == 1) {
                listCandidateXPathAnchors(node, n, conditions);
            }

            if (n.parentElement) {
                const result = n.getRootNode().evaluate(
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
            // conditions.sort((a, b) => {
            //     let alen = a.length;
            //     let blen = b.length;
            //     if (a.match(/^[a-zA-Z0-9_-]+\[[0-9]+\]/))
            //         alen += TAG_WITH_INDEX_PENALTY;
            //     if (b.match(/^[a-zA-Z0-9_-]+\[[0-9]+\]/))
            //         blen += TAG_WITH_INDEX_PENALTY;
            //     return alen - blen;
            // });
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
            const selected = forNode.getRootNode().querySelectorAll(cssSelector);
            if (selected.length == 1 && selected[0] === forNode)
                return cssSelector;
        } catch (e) {
            console.log(e);
        }
        return null;
    };

    const findUniqueCSSSelectorOf = node => {
        const fullPath = [];
        if (!('tagName' in node))
            return false;

        for (let n = node;n;n = n.parentElement) {
            const conditions = [];
            if (n != node)
                conditions.push('');

            const attributeConds = [];
            for (let attr of n.attributes)
                if (!['style', 'class'].includes(attr.name) && attr.value && (includeInternalAttributes || attr.name.at(-1) != '_')) {
                    attributeConds.push(`[${attr.name} = "${escapeCSSString(attr.value)}"]`);
                }

            for (let ci = 0;ci < n.classList.length;++ci)
                attributeConds.push(`.${n.classList[ci]}`);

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
        },
        'left-mouse-button-up': (message, sender, sendResponse) => {
            onLeftMouseButtonUp();
        },
        'assert-page-title': (message, sender, sendResponse) => {
            if (!mimickerEnabled)
                return;

            lastEventUnit.eventData.type = '*assert-page-title';
            lastEventUnit.title = document.title;
            chrome.runtime.sendMessage({
                action: 'add-event-unit', 
                eventUnit: lastEventUnit,
            });
        },
        'assert-text-display': (message, sender, sendResponse) => {
            if (!mimickerEnabled)
                return;

            lastEventUnit.eventData.type = '*assert-text-display';
            chrome.runtime.sendMessage({
                action: 'add-event-unit', 
                eventUnit: lastEventUnit
            });
        },
        'assert-text-display-of-tag': (message, sender, sendResponse) => {
            if (!mimickerEnabled)
                return;

            lastEventUnit.eventData.type = '*assert-text-display-of-tag';
            if (lastEventUnit.pathInfo.preferMethod == 'Text') {
                let minLength = -1;
                for (const method in lastEventUnit.pathInfo.pathMap) {
                    if (method == 'Text')
                        continue;

                    if (minLength == -1 || minLength > lastEventUnit.pathInfo.pathMap[method].length) {
                        minLength = lastEventUnit.pathInfo.pathMap[method].length;
                        lastEventUnit.pathInfo.preferMethod = method;
                    }
                }
                if (lastEventUnit.pathInfo.preferMethod != 'Text')
                    delete lastEventUnit.pathInfo.pathMap['Text'];
            }
            chrome.runtime.sendMessage({
                action: 'add-event-unit', 
                eventUnit: lastEventUnit
            });
        },
        'assert-image-data': (message, sender, sendResponse) => {
            if (!mimickerEnabled)
                return;

            lastEventUnit.eventData.type = '*assert-image-data';
            lastEventUnit.pathInfo = message.imageInfo.pathInfo;
            lastEventUnit.dataHash = message.imageInfo.dataHash;
            lastEventUnit.isBad = message.imageInfo.isBad;
            chrome.runtime.sendMessage({
                action: 'add-event-unit', 
                eventUnit: lastEventUnit
            });
        },
        'assert-image-avail': (message, sender, sendResponse) => {
            if (!mimickerEnabled)
                return;

            lastEventUnit.eventData.type = '*assert-image-avail';
            lastEventUnit.pathInfo = message.imageInfo.pathInfo;
            lastEventUnit.dataHash = message.imageInfo.dataHash;
            lastEventUnit.isBad = message.imageInfo.isBad;
            chrome.runtime.sendMessage({
                action: 'add-event-unit', 
                eventUnit: lastEventUnit
            });
        },
        'assert-image-unavail': (message, sender, sendResponse) => {
            if (!mimickerEnabled)
                return;

            lastEventUnit.eventData.type = '*assert-image-unavail';
            lastEventUnit.pathInfo = message.imageInfo.pathInfo;
            lastEventUnit.dataHash = message.imageInfo.dataHash;
            lastEventUnit.isBad = message.imageInfo.isBad;
            chrome.runtime.sendMessage({
                action: 'add-event-unit', 
                eventUnit: lastEventUnit
            });
        },
        'assert-attr-value': (message, sender, sendResponse) => {
            if (!mimickerEnabled)
                return;

            lastEventUnit.eventData = message.eventUnit.eventData;
            lastEventUnit.pathInfo = message.eventUnit.pathInfo;
            lastEventUnit.tagName = message.eventUnit.tagName;
            lastEventUnit.eventData.type = '*assert-attr-value';
            lastEventUnit.attrName = message.attrName;
            lastEventUnit.attrValue = message.attrValue;
            chrome.runtime.sendMessage({
                action: 'add-event-unit', 
                eventUnit: lastEventUnit,
            });
        },
    };

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        const handler = messageHandlerMap[message.action];
        if (typeof handler == 'function') {
            handler(message, sender, sendResponse);
        }
    });

    const defaultViewFromNode = (node, pathParts) => {
        while ('getRootNode' in node) {
            node = node.getRootNode();
            if ((node instanceof ShadowRoot) || node?.constructor?.name === 'ShadowRoot') {
                const tagPath = getTagPathInfo(node.host);
                const path = tagPath.pathMap[tagPath.preferMethod];
                pathParts.push(`${tagPath.preferMethod}:${escapeFrameName(path)}`);
                pathParts.push('shadow:');
                node = node.host;
            }
            else
                break;
        }
        let defaultView;
        if (node instanceof Window)
            defaultView = node;
        else
            defaultView = node.defaultView;
        return defaultView;
    };

    let report_frame_cross_origin_error = true;
    const getFramePath = node => {
        if (node == null)
            return undefined;

        const pathParts = [];
        while (node) {
            if (!('getRootNode' in node))
                break;

            node = node.getRootNode();
            if ((node instanceof ShadowRoot) || node?.constructor?.name === 'ShadowRoot') {
                node = node.host;
                const tagPath = getTagPathInfo(node);
                const path = tagPath.pathMap[tagPath.preferMethod];
                pathParts.push('shadow:');
                pathParts.push(`${tagPath.preferMethod}:${escapeFrameName(path)}`);
            }
            else {
                let defaultView;
                if (node instanceof Window)
                    defaultView = node;
                else
                    defaultView = node.defaultView;
                if (!defaultView.frameElement) {
                    if (defaultView !== defaultView.top) {
                        if (report_frame_cross_origin_error)
                            chrome.runtime.sendMessage({
                                action: 'report-message',
                                messageId: 'frameCrossOrigin',
                                type: 'error'
                            });
                    }
                    break;
                }
                const parentFrame = defaultView.frameElement;
                if (!parentFrame)
                    break;
                const name = parentFrame.getAttribute('name');
                const parentWindow = parentFrame.ownerDocument.defaultView;
                if (name && parentWindow.frames[name].frameElement === parentFrame)
                    pathParts.push(escapeFrameName(name));
                else {
                    const tagPath = getTagPathInfo(parentFrame);
                    const path = tagPath.pathMap[tagPath.preferMethod];
                    pathParts.push(`${tagPath.preferMethod}:${escapeFrameName(path)}`);
                }
                node = parentFrame;
            }
        }
        return '/' + pathParts.reverse().join('/');
    };

    const cssChaos = (cs) => {
        return [...cs.matchAll(/:nth-child\([^)]+\)/g)].length * TAG_WITH_INDEX_PENALTY;
    };

    const textChaos = (x) => {
        return 0;
    };

    const xpathChaos = (xpath) => {
        return [...xpath.matchAll(/([a-zA-Z0-9_-]+|\*)\[\s*[0-9]+\s*\]/g)].length * TAG_WITH_INDEX_PENALTY;
    };

    const getTagPathInfo = node => {
        if (!node)
            return undefined;

        const finders = {
            'XPATH': findUniqueXPathOf,
            'CSS': findUniqueCSSSelectorOf,
            'Text': findUniqueTextOf
        };
        const chaoses = {
            'XPATH': xpathChaos,
            'CSS': cssChaos,
            'Text': textChaos
        };
        const tagPaths = {};
        let preferMethod = null;
        for (let method in finders) {
            const path = finders[method](node);
            const chaosThis = chaoses[method];
            const chaosPreferred = chaoses[preferMethod || method];
            if (path) {
                tagPaths[method] = path;
                if (preferMethod === null || path.length + chaosThis(path) < tagPaths[preferMethod].length + chaosPreferred(tagPaths[preferMethod]))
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

    const nonTextInputTypes = [
        'checkbox', 'radio', 'button', 'submit', 
        'reset', 'file', 'hidden', 'image'
    ];

    const buildEventUnit = e => {
        let windowFromTag = e.target ?? document.body;
        if (windowFromTag) {
            if (!windowFromTag.ownerDocument && windowFromTag.parentElement)
                windowFromTag = windowFromTag.parentElement;
        }
        const windowName = windowFromTag ? (windowFromTag.ownerDocument ?? windowFromTag).defaultView.name : '';
        let editable = false;
        let htmlValue;
        if (e.target) {
            if (e.target.tagName == 'TEXTAREA' ||
                e.target.tagName == 'INPUT' && !nonTextInputTypes.includes(e.target.type)) {
                editable = true;
            }
            else if (["plaintext-only", "true"].includes(e.target.contentEditable)) {
                htmlValue = e.target.innerHTML;
                editable = true;
            }
        }
        const eu = {
            eventData: simpleFieldsOnly(e),
            tagData: simpleFieldsOnly(e.target),
            pathInfo: getTagPathInfo(e.target),
            framePath: getFramePath(e.target ?? window),
            text: (e.target ?? {}).textContent,
            innerText: (e.target ?? {}).innerText,
            value: (e.target ?? {}).value,
            checked: (e.target ?? {}).checked,
            windowName: windowName,
            editable: editable,
            htmlValue: htmlValue
        };
        return eu;
    };

    const imageInfoCache = new WeakMap();

    const accelerateImageInfo = e => {
        const anImg = e.target;
        if (anImg.tagName != 'IMG')
            return;

        if (anImg.naturalWidth) {
            if (imageInfoCache.has(anImg))
                return;

            const canvas = document.createElement('CANVAS');
            canvas.width = anImg.naturalWidth;
            canvas.height = anImg.naturalHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(anImg, 0, 0);
            try {
                const imgdata = ctx.getImageData(0,0,canvas.width,canvas.height);
                crypto.subtle.digest('SHA-512', imgdata.data).then(hashBuffer => {
                    const prehash = imgdata.width + ',' 
                        + imgdata.height + ',' 
                        + Array
                            .from(new Uint8Array(hashBuffer))
                            .map(b => b.toString(16).padStart(2, '0'))
                            .join('');
                    const encoder = new TextEncoder();
                    crypto.subtle.digest('SHA-256', encoder.encode(prehash))
                });
            } catch (e) {}
            imageInfoCache.set(anImg, true);
        }
    };

    const getDataOfImages = node => {
        return new Promise((resolve) => {
            const images = [];
            if (node.tagName == 'IMG')
                images.push(node);
            images.push(...node.querySelectorAll('IMG'));
            const imageInfoList = [];
            const imagePromises = [];
            for (const anImg of images) {
                const imageInfo = {
                    pathInfo: getTagPathInfo(anImg),
                    dataURL: undefined,
                    dataHash: undefined,
                    isBad: false
                };
                imageInfoList.push(imageInfo);
                if (anImg.naturalWidth) {
                    const canvas = document.createElement('CANVAS');
                    canvas.width = anImg.naturalWidth;
                    canvas.height = anImg.naturalHeight;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(anImg, 0, 0);
                    imagePromises.push(new Promise(imgResolve => {
                        try {
                            const imgdata = ctx.getImageData(0,0,canvas.width,canvas.height);
                            crypto.subtle.digest('SHA-512', imgdata.data).then(hashBuffer => {
                                const prehash = imgdata.width + ',' 
                                    + imgdata.height + ',' 
                                    + Array
                                        .from(new Uint8Array(hashBuffer))
                                        .map(b => b.toString(16).padStart(2, '0'))
                                        .join('');
                                const encoder = new TextEncoder();
                                crypto.subtle.digest('SHA-256', encoder.encode(prehash))
                                .then(hashbuf => {
                                    const hasharr = Array.from(new Uint8Array(hashbuf));
                                    const hex = hasharr.map(b => b.toString(16).padStart(2, '0')).join('');
                                    imageInfo.dataHash = 'v1:' + hex;
                                    imgResolve();
                                });
                            });
                        } catch (e) {
                            imgResolve();
                        }
                    }));
                }
                else
                    imageInfo.isBad = true;
            }
            Promise.all(imagePromises).then(() => resolve(imageInfoList));
        });
    };

    let lastEventUnit = null;
    let lastResizeObserver = null;
    let lastStartSize = null;
    let lastEndSize = null;
    let lastSelectedText = '';

    const onLeftMouseButtonUp = () => {
        let resizeEventUnit;
        if (lastResizeObserver) {
            const pseudoEvent = {target: lastStartSize.target, ...lastEventUnit.eventData};
            resizeEventUnit = buildEventUnit(pseudoEvent);
            resizeEventUnit.eventData.type = '*resize';
            resizeEventUnit.sizeDiff = {
                widthDiff: lastEndSize.width - lastStartSize.width,
                heightDiff: lastEndSize.height - lastStartSize.height
            };
            lastResizeObserver.disconnect();
            lastResizeObserver = null;
        }
        lastEventTarget = null;
        lastStartSize = null;
        lastEndSize = null;

        if (resizeEventUnit && (resizeEventUnit.sizeDiff.widthDiff || resizeEventUnit.sizeDiff.heightDiff)) {
            chrome.runtime.sendMessage({
                action: 'add-event-unit', 
                eventUnit: resizeEventUnit
            });
        }
    };

    const onEvent = (e) => {
        e.__mimicker_phase_count = (e.__mimicker_phase_count ?? 0) + 1;
        if (e.__mimicker_phase_count != 1)
            return;

        if (!mimickerEnabled) {
            chrome.runtime.sendMessage({action: 'mimicker-as-disabled'});
            return;
        }

        if (e.type == 'mouseover') {
            accelerateImageInfo(e);
            return;
        }

        let skipAddEventUnit = false;
        let updateContextMenuOnly = false;
        if (e.type == 'mousedown') {

            // Some important events like "change" happens after "mousedown".
            // If "mousedown" is added, it will break a continguous sequence of events,
            // like input events, into separate event sequences, thus causing noise.
            skipAddEventUnit = true;
            if (e.button == 0) {
                lastStartSize = {
                    width: e.target.clientWidth,
                    height: e.target.clientHeight,
                    timestamp: Date.now(),
                    target: e.target
                };
                lastEndSize = {
                    width: lastStartSize.clientWidth,
                    height: lastStartSize.clientHeight,
                    timestamp: lastStartSize.timestamp
                };

                if (lastResizeObserver)
                    lastResizeObserver.disconnect();
                lastResizeObserver = new ResizeObserver((entries) => {
                    entries.forEach(entry => {
                        lastEndSize = {
                            width: e.target.clientWidth,
                            height: e.target.clientHeight,
                            timestamp: Date.now()
                        };
                    });
                });
                lastResizeObserver.observe(e.target, {box: 'content-box'});
            }
            else if (e.button == 2)
                updateContextMenuOnly = true;
        }
        else if (e.type == 'keydown') {
            if (e.key == 'ContextMenu')
                updateContextMenuOnly = true;
        }

        if (e.type == 'mouseup' && e.button == 0) {
            chrome.runtime.sendMessage({
                action: 'relay-broadcast-message',
                message: {action: 'left-mouse-button-up'}
            });
        }

        if (updateContextMenuOnly) {
            const imageDataPromise = getDataOfImages(e.target);
            const attrList = [];
            for (const attr of e.target.attributes) {
                if (!includeInternalAttributes && attr.name.at(-1) == '_')
                    continue;
                attrList.push({
                    name: attr.name,
                    value: attr.value
                });
            }

            imageDataPromise.then(imageInfoList => {
                chrome.runtime.sendMessage({
                    action: 'update-contextmenu',
                    state: {
                        enabled: mimickerEnabled,
                        innerTextAvail: !!e.target.innerText,
                        tagName: e.target.tagName,
                        imageInfoList: imageInfoList,
                        attrList: attrList
                    }
                });
            });
            return;
        }

        let thisEventUnit = buildEventUnit(e);

        if (e.type == 'selectionchange') {
            const selection = window.getSelection();
            const rangeInfoList = [];
            for (let si = 0;si < selection.rangeCount;++si) {
                const range = selection.getRangeAt(si);
                const startPathInfo = getTagPathInfo(range.startContainer);
                const endPathInfo = getTagPathInfo(range.endContainer);
                rangeInfoList.push({
                    start: {
                        pathInfo: startPathInfo,
                        offset: range.startOffset
                    },
                    end: {
                        pathInfo: endPathInfo,
                        offset: range.endOffset
                    }
                });
            }
            thisEventUnit.rangeInfoList = rangeInfoList;
            const selectedText = selection.toString();
            if (lastSelectedText === selectedText)
                return;
            lastSelectedText = selectedText;
        }

        if (!thisEventUnit.pathInfo.preferMethod && lastEventUnit)
            thisEventUnit.pathInfo = lastEventUnit.pathInfo;

        if (!skipAddEventUnit) {
            chrome.runtime.sendMessage({
                action: 'add-event-unit', 
                eventUnit: thisEventUnit
            });
        }
        lastEventUnit = thisEventUnit;
    };

    const installEvents = node => {
        if (!node || !('addEventListener' in node))
            return;

        if (node.___mimicker_action_monitor_installed)
            return;

        node.___mimicker_action_monitor_installed = true;

        for (let eventName of ['click', 'keydown', 'keyup', 'mousedown', 'mouseup', 'change', 'mouseover', 'contextmenu']) {
            node.addEventListener(eventName, onEvent);
        }
    };

    document.addEventListener('selectionchange', onEvent);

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


    checkEnableMonitoring(document);
    onSettingsChange().then(() => {
        if (mimickerEnabled) {
            report_frame_cross_origin_error = false;
            chrome.runtime.sendMessage({
                action: 'add-event-unit', 
                eventUnit: buildEventUnit({
                    type: '*pageload'
                })
            });
            report_frame_cross_origin_error = true;
        }
    });
})();