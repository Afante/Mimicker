const escapeList = ['<', '>'];

const languageForms = {
    // Assertions
    assertAttrValue: "Assert attribute <attrName> of <path> equals <attrValue>.",
    assertImageAvail: "Assert image <path> is available.",
    assertImageData: "Assert data of image <path> matches the hash <dataHash>.",
    assertImageUnavail: "Assert image <path> is unavailable.",
    assertPageTitle: "Assert page title is <title>.",
    assertPropValue: "Assert property <propName> of <path> equals <propValue>.",
    assertTagHasText: "Assert text of <path> is <text>.",
    assertTextDisplay: "Assert displayed text of <path> is <text>.",

    // Inputs
    check: "Check <path>.",
    uncheck: "Uncheck <path>.",
    click: "Click <path>.",
    input: "Input <value> into <path>.",
    choose: "Choose the option with value <value> of <path>.",

    // Selections
    addSelection: "Add selection from <startPath> at <startOffset> to <endPath> at <endOffset>.",
    clearSelection: "Clear selection.",

    // Page states
    waitForPageLoad: "Wait For page load.",
    prepareForPageLoad: "Prepare for page load.",

    // DOM manipulations
    resize: "Resize <path> by (<dWidth>, <dHeight>).",
    setProperty: "Set property <propName> of <path> as <htmlValue>.",

    // Frame switching
    toFrame: "Switch to the frame at <path>.",
    toLastTab: "Switch to the last tab.",
    toTab: "Switch to tab named <name>.",
};

const localeMessages = {
    frameCrossOrigin: 'Frame crossed origin, cannot reliably trace its path.'
};

export {escapeList, languageForms, localeMessages};