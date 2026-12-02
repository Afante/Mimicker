const commandLanguageMap = {};
const defaultEscapeList = ['&', '\r', '\n'];
(() => {
    for (let c = 0;c < 32;++c) {
        defaultEscapeList.push(String.fromCharCode(c));
    }
})();

import {escapeList, languageForms, localeMessages} from "./en-commands.js";
commandLanguageMap["en"] = {escapeList: escapeList, languageForms: languageForms, messages: localeMessages};
import {LANGUAGES} from "./languages.js";

(() => {
    const language_list = ["ja", "zh"];
    for (const lang of language_list) {
        commandLanguageMap[lang] = JSON.parse(JSON.stringify(commandLanguageMap["en"]));
        for (const key in commandLanguageMap["en"].languageForms) {
            const text = commandLanguageMap["en"].languageForms[key];
            if ((LANGUAGES[text]??{})[lang]) {
                commandLanguageMap[lang].languageForms[key] = LANGUAGES[text][lang];
            }
        }
        for (const key in commandLanguageMap["en"].localeMessages) {
            const text = commandLanguageMap["en"].localeMessages[key];
            if ((LANGUAGES[text]??{})[lang]) {
                commandLanguageMap[lang].localeMessages[key] = LANGUAGES[text][lang];
            }
        }
    }
})();

const getLanguageSearchOrder = () => {
    const searchOrder = [navigator.language];
    const langparts = navigator.language.split('-');
    searchOrder.push(langparts[0]);
    if (!searchOrder.includes("en"))
        searchOrder.push("en");
    return searchOrder;
};

const escapeCommandStr = (str, escapeList) => {
    const escapeMap = {};
    escapeList.forEach(v => {escapeMap[v] = 1});
    return str.replace(/./gs, c => {
        if (c in escapeMap)
            return `&#x${c.charCodeAt(0).toString(16).padStart(2, '0')};`;
        return c;
    });
};

const translate = (cmdUnit) => {
    const languageOrder = getLanguageSearchOrder();
    let useLangConf = null;
    for (let lang of languageOrder) {
        if (cmdUnit.commandId in ((commandLanguageMap[lang] ?? {}).languageForms ?? {})) {
            useLangConf = commandLanguageMap[lang];
            break;
        }
    }
    if (useLangConf === null)
        return `# Command not found: ${JSON.stringify(cmdUnit)}`;
    const template = useLangConf.languageForms[cmdUnit.commandId];
    const commandText = template.replace(/<([a-zA-Z0-6_-]+)>/g, (match, name) => {
        const content = escapeCommandStr(cmdUnit.args[name], [...defaultEscapeList, ...useLangConf.escapeList]);
        return `<${content}>`;
    });
    return commandText;
};

const getMessage = messageId => {
    const languageOrder = getLanguageSearchOrder();
    let useLangConf = null;
    for (let lang of languageOrder) {
        if (messageId in ((commandLanguageMap[lang] ?? {}).messages ?? {})) {
            useLangConf = commandLanguageMap[lang];
            break;
        }
    }
    if (useLangConf === null)
        return `# Message not found: ${messageId}`;
    return useLangConf.messages[messageId];
};

export {
    translate,
    escapeCommandStr,
    getMessage
};