const escapeList = ['<', '>'];

const languageForms = {
    toTab: "Switch to tab named <%(name)>.",
    toFrontTab: "Switch to the front tab.",
    toFrame: "Switch to the frame at <%(path)>.",
    prepareForPageLoad: "Prepare for page load.",
    confirmPageLoad: "Confirm page load.",
    click: "Click on <%(path)>.",
    input: "Input <%(value)> into <%(path)>.",
    setInnerHTML: "Set content of <%(path)> as <%(htmlValue)>.",
    assertPageTitle: "Assert page title is <%(title)>.",
    assertTextDisplay: "Assert text <%(text)> is displayed.",
    assertTagHasText: "Assert <%(path)> has <%(text)>.",
    assertImageAvail: "Assert image <%(path)> is available.",
    assertImageUnavail: "Assert image <%(path)> is unavailable.",
    assertImageData: "Assert image <%(path)> has data <%(dataURL)>.",
    assertAttrValue: "Assert attribute <%(attrName)> of <%(path)> has value <%(attrValue)>.",
    resize: "Resize <%(path)> by (<%(dWidth)>, <%(dHeight)>).",
    clearSelection: "Clear selection.",
    addSelection: "Add selection from <%(startPath)> at <%(startOffset)> to <%(endPath)> at <%(endOffset)>.",
};

const localeMessages = {
    frameCrossOrigin: 'Frame crossed origin, cannot reliably trace its path.'
};

export {escapeList, languageForms, localeMessages};