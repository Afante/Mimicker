const escapeList = ['<', '>'];

const languageForms = {
    toTab: "Switch to tab named <%(name)>.",
    toFrontTab: "Switch to the front tab.",
    toFrame: "Switch to the frame at <%(path)>.",
    prepareForPageLoad: "Prepare for page load.",
    confirmPageLoad: "Confirm page load.",
    clickByCSS: "Click by CSS Selector <%(path)>.",
    clickByXPATH: "Click by XPath <%(path)>.",
    clickByText: "Click the tag of text <%(path)>.",
    inputIntoByCSS: "Input <%(value)> into the tag identified by CSS selector <%(path)>.",
    inputIntoByXPATH: "Input <%(value)> into the tag identified by Xpath <%(path)>.",
    inputIntoByText: "Input <%(value)> into the tag identified by text <%(path)>."
};

export {escapeList, languageForms};