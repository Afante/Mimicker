"strict";

import { invokeTests, Helper, urlFromFullPath, waitingScope, __testroot, Settings } from "../../common.mjs";
import { By } from 'selenium-webdriver';
import assert from 'assert';
import path from 'path';

await invokeTests(/** @param {Helper} H */ async H => {
    const [extensionWindow, contentWindow] = await H.driver.getAllWindowHandles();
    await H.get(`${H.serverHome()}/functions/input/inputs.html`);

    await H.sendKeysTo(By.css(".input-A input"), "abc");
    await H.sendKeysTo(By.css(".input-A input"), "abc");
    await H.sendKeysTo(By.css(".input-A input:nth-child(2)"), "efg");

    await H.sendKeysTo(By.css(":not(.input-A) > input:nth-child(2)"), "hij");

    await H.click(By.css('input[type="checkbox"]:nth-child(2)'));
    await H.click(By.css('input[type="checkbox"]:nth-child(1)'));

    await H.click(By.css('input[name="radio1"]:nth-child(6)'));
    await H.click(By.css('input[name="radio1"]:nth-child(5)'));

    await H.switchTo().window(extensionWindow);
    const expectedCommandTexts = [
        'Input <abcabc> into <CSS:.input-A INPUT:nth-child(1)>.',
        'Input <efg> into <CSS:.input-A INPUT:nth-child(2)>.',
        "Input <hij> into <XPATH://DIV[@class = 'input-A']/../INPUT>.",
        "Input <hij> into <XPATH://DIV[@class = 'input-A']/../INPUT>.",
        'Uncheck <CSS:.input-B INPUT:nth-child(2)>.',
        'Check <CSS:.input-B INPUT:nth-child(1)>.',
        'Check <XPATH://INPUT[4]>.',
        'Check <XPATH://INPUT[3]>.',
    ];

    const commandTextDOMs = await H.finds(By.css('.command-list .command-row .command-text'));
    for (let ci = 0;ci < commandTextDOMs.length;++ci) {
        const gotCommandText = await commandTextDOMs[ci].getProperty('textContent');
        if (!(gotCommandText == expectedCommandTexts[ci]))
        {
            console.log(`ci = ${ci}`);
            console.log(`exp: ${expectedCommandTexts[ci]}`);
            console.log(`got: ${gotCommandText}`);
        }
        assert(gotCommandText == expectedCommandTexts[ci]);
    }
});
