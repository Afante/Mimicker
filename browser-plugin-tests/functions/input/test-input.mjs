import { invokeTests, Helper, urlFromFullPath, waitingScope, __testroot, Settings } from "../../common.mjs";
import { By } from 'selenium-webdriver';
import assert from 'assert';
import path from 'path';

await invokeTests(/** @param {Helper} H */ async H => {
    const [extensionWindow, contentWindow] = await H.driver.getAllWindowHandles();
    await H.get(urlFromFullPath(path.join(__testroot, 'functions', 'input', 'inputs.html')));

    await H.switchTo().window(extensionWindow);

    // Wait for the last result appeared.
    await waitingScope(2000, async () => {
        await H.find(By.css('#number-check-13'));
    });

    const domCommandTexts = await H.finds(By.css('.command-text'));

    const expectedTexts = [
        'Click on <Text:Text A>.',
        'Click on <Text:Text B>.',
        'Click on <XPATH://P[3]>.',
        'Click on <XPATH://P[4]>.',
        'Click on <CSS:[mark1 = "mark"]>.',
        'Click on <CSS:INPUT:nth-child(1)>.',
        `Click on <XPATH://DIV[@id = 'by-method-input']/INPUT>.`,
        `Switch to the frame at </CSS:IFRAME>.`,
        `Click on <Text:Button1>.`,
        `Switch to the frame at </frame2>.`,
        `Click on <Text:Button1>.`,
        `Switch to the frame at </CSS:[id = "shadow-root1"]/shadow:/CSS:IFRAME>.`,
        `Click on <Text:Button1>.`,
    ];
    for (let dcti = 0;dcti < domCommandTexts.length;++dcti) {
        assert(await domCommandTexts[dcti].getProperty('textContent'), expectedTexts);    
    }
});
