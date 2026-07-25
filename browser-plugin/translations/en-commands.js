const escapeList = ['<', '>'];

const languageForms = {
    // Assertions
    assertAttrValue: "Assert attribute <%(attrName)> of <%(path)> has value <%(attrValue)>.",
    assertImageAvail: "Assert image <%(path)> is available.",
    assertImageData: "Assert image <%(path)> has data <%(dataURL)>.",
    assertImageUnavail: "Assert image <%(path)> is unavailable.",
    assertPageTitle: "Assert page title is <%(title)>.",
    assertTagHasText: "Assert <%(path)> has <%(text)>.",
    assertTextDisplay: "Assert text <%(text)> is displayed.",

    // Inputs
    check: "Check <%(path)>.",
    uncheck: "Uncheck <%(path)>.",
    click: "Click on <%(path)>.",
    input: "Input <%(value)> into <%(path)>.",
    choose: "Choose option <%(value)> of <%(path)>",

    // Selections
    addSelection: "Add selection from <%(startPath)> at <%(startOffset)> to <%(endPath)> at <%(endOffset)>.",
    clearSelection: "Clear selection.",

    // Page states
    confirmPageLoad: "Confirm page load.",
    prepareForPageLoad: "Prepare for page load.",
    resize: "Resize <%(path)> by (<%(dWidth)>, <%(dHeight)>).",
    setProperty: "Set property <%(propName)> of <%(path)> as <%(htmlValue)>.",

    // Frame switching
    toFrame: "Switch to the frame at <%(path)>.",
    toFrontTab: "Switch to the front tab.",
    toTab: "Switch to tab named <%(name)>.",
};

const localeMessages = {
    frameCrossOrigin: 'Frame crossed origin, cannot reliably trace its path.'
};

export {escapeList, languageForms, localeMessages};