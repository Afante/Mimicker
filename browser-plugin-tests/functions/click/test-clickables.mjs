import { invokeTests, Helper, urlFromFullPath, waitingScope, __testroot, commandMenuitemCode, LocalHttpServer } from "../../common.mjs";
import { By } from 'selenium-webdriver';
import assert from 'assert';
import path from 'path';

await invokeTests(/** @param {Helper} H */ async H => {
    const [extensionWindow, contentWindow] = await H.driver.getAllWindowHandles();
    // await H.get(urlFromFullPath(path.join(__testroot, 'functions', 'click', 'clickables.html')));
    await H.get(`${H.serverHome()}/functions/click/clickables.html`);
    
    // 1
    await H.click(By.xpath('//*[@id = "by-methods-p"]/p[1]'));
    // 2
    await H.click(By.xpath('//*[@id = "by-methods-p"]/p[2]'));
    // 3
    await H.click(By.xpath('//*[@id = "by-methods-p"]/p[3]'));
    // 4
    await H.click(By.xpath('//*[@id = "by-methods-p"]/p[4]'));
    // 5
    await H.click(By.xpath('//*[@id = "by-methods-p"]/p[5]'));
    // 6
    await H.click(By.css('.input-A > input'));
    // 7
    await H.click(By.css('#by-method-input > input'));
    // 8, 9
    await H.switchTo().frame(await H.find(By.css('iframe')));
    await H.click(By.css('button'));
    await waitingScope(2000, async () => {
        await H.switchTo().window(extensionWindow);
        await H.waitExists(By.css(`#number-check-9`));
        await H.switchTo().window(contentWindow);
    });
    // 10, 11
    await H.switchTo().window(contentWindow);
    await H.switchTo().frame(await H.find(By.css('[name="frame2"]')));
    await H.click(By.css('button'));
    await waitingScope(2000, async () => {
        await H.switchTo().window(extensionWindow);
        await H.waitExists(By.css(`#number-check-11`));
        await H.switchTo().window(contentWindow);
    });
    // 12
    await H.switchTo().window(contentWindow);
    await H.execScript(`document.querySelector('#shadow-root1').shadowRoot.querySelector('iframe').contentDocument.querySelector('button').click();`);
    await H.switchTo().window(extensionWindow);
    await waitingScope(2000, async () => {
        await H.waitExists(By.css(`#number-check-13`));
    });
    // 14, 15
    await H.switchTo().window(contentWindow);
    await H.click(By.css('article span:nth-child(1)'));

    // 16
    await H.click(By.css('table table table tr:first-child td:first-child'));
    // 17
    await H.click(By.css('table table table tr:nth-child(3) td:first-child'));

    await H.switchTo().window(extensionWindow);

    const expectedResults = [
        // 1
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXTM",
            defCode: 'T', 
            codeToText: {
                C: "Click on <CSS:P:nth-child(1)>.",
                X: "Click on <XPATH://P[text() = 'Text A']>.",
                T: "Click on <Text:Text A>.",
            }
        },
        // 2
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXTM",
            defCode: 'T', 
            codeToText: {
                C: "Click on <CSS:P:nth-child(2)>.",
                X: "Click on <XPATH://P[text() = 'Text B']>.",
                T: "Click on <Text:Text B>.",
            }
        },
        // 3
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXM",
            defCode: 'X', 
            codeToText: {
                C: "Click on <CSS:P:nth-child(3)>.",
                X: "Click on <XPATH://P[3]>."
            }
        },
        // 4
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXM",
            defCode: 'X', 
            codeToText: {
                C: "Click on <CSS:P:nth-child(4)>.",
                X: "Click on <XPATH://P[4]>.",
            }
        },
        // 5
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXM",
            defCode: 'C', 
            codeToText: {
                C: `Click on <CSS:[mark1 = "mark"]>.`,
                X: "Click on <XPATH://P[@mark1 = 'mark']>.",
            }
        },
        // 6
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXM",
            defCode: 'C', 
            codeToText: {
                C: `Click on <CSS:INPUT:nth-child(1)>.`,
                X: "Click on <XPATH://DIV[@class = 'input-A']/INPUT[1]>.",
            }
        },
        // 7
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "XM",
            defCode: 'X', 
            codeToText: {
                X: "Click on <XPATH://DIV[@id = 'by-method-input']/INPUT>.",
            }
        },
        // 8
        {   text: `Switch to the frame at </CSS:IFRAME\\x3anth-child(3)>.`, 
            hasMenu: false, 
            hasCross: false, 
            menuItems: ""
        },
        // 9
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXTM",
            defCode: 'T', 
            codeToText: {
                C: "Click on <CSS:BUTTON>.",
                X: "Click on <XPATH://BUTTON>.",
                T: "Click on <Text:Button1>."
            }
        },
        // 10
        {   text: `Switch to the frame at </frame2>.`, 
            hasMenu: false, 
            hasCross: false, 
            menuItems: ""
        },
        // 11
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXTM",
            defCode: 'T', 
            codeToText: {
                C: "Click on <CSS:BUTTON>.",
                X: "Click on <XPATH://BUTTON>.",
                T: "Click on <Text:Button1>."
            }
        },
        // 12
        {   text: `Switch to the frame at </CSS:[id = "shadow-root1"]/shadow:/CSS:IFRAME>.`, 
            hasMenu: false, 
            hasCross: false, 
            menuItems: ""
        },
        // 13
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXTM",
            defCode: 'T', 
            codeToText: {
                C: "Click on <CSS:BUTTON>.",
                X: "Click on <XPATH://BUTTON>.",
                T: "Click on <Text:Button1>."
            }
        },
        // 14
        {   text: `Switch to the frame at </>.`, 
            hasMenu: false, 
            hasCross: false, 
            menuItems: ""
        },
        // 15
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXM",
            defCode: 'X', 
            codeToText: {
                C: "Click on <CSS:ARTICLE:nth-child(7) SPAN:nth-child(1)>.",
                X: "Click on <XPATH://ARTICLE[1]/SPAN[1]>.",
            }
        },
        // 16
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXM",
            defCode: 'X', 
            codeToText: {
                C: "Click on <CSS:TR:nth-child(1) TD TABLE TBODY TR:nth-child(1) TD:nth-child(1)>.",
                X: "Click on <XPATH://TD[text() = '2026-01-01']/../TD[text() = ' ● ']>.",
            }
        },
        // 17
        {   hasMenu: true, 
            hasCross: true, 
            menuItems: "CXM",
            defCode: 'X', 
            codeToText: {
                C: "Click on <CSS:TABLE:nth-child(1) TBODY TR:nth-child(3) TD:nth-child(1)>.",
                X: "Click on <XPATH://TD[text() = 'td-c']/../TD[text() = ' ● ']>.",
            }
        },
    ];
    const domCommandTexts = await H.finds(By.css('.command-text'));

    // Wait for the last result appeared.
    await waitingScope(2000, async () => {
        await H.find(By.css(`#number-check-${expectedResults.length}`));
    });

    for (let eri = 0;eri < domCommandTexts.length;++eri) {
        console.log(`Click assertion set: eri = ${eri}`);
        const er = expectedResults[eri];
        await H.assertVisible(By.css(`.command-list .command-row:nth-child(${eri + 1}) .right-click-button`), er.hasMenu);
        await H.assertVisible(By.css(`.command-list .command-row:nth-child(${eri + 1}) .cross-button`), er.hasCross);
        const displayedText = await domCommandTexts[eri].getProperty('textContent');
        const expectedText = er.text ?? er.codeToText[er.defCode];
        assert(displayedText == expectedText);
    }

    // Check context menu display
    for (let eri = 0;eri < domCommandTexts.length;++eri) {
        console.log(`Context menu assertion set: eri = ${eri}`);
        const er = expectedResults[eri];
        if (er.hasMenu) {
            await H.contextClick(By.css(`.command-list .command-row:nth-child(${eri + 1})`));
            await H.waitVisible(By.css(`.command-menu`));
            const menuItemCount = await H.execScript(`return document.querySelectorAll('.command-menu .command-menuitem[class*="-available"]').length;`);
            assert.equal(menuItemCount, er.menuItems.length);
            for (const c of er.menuItems) {
                await H.assertVisible(By.css(commandMenuitemCode[c]));
            }
            await H.click(By.css(`.panel-toolbar`));
            await H.waitVisible(By.css(`.command-menu`), false);
        }
        else {
            await H.contextClick(By.css(`.command-list .command-row:nth-child(${eri + 1})`));
            await H.waitVisible(By.css(`.command-menu`), false);
        }
    }

    // Check methods
    for (let eri = 0;eri < domCommandTexts.length;++eri) {
        console.log(`Check methods assertion set: eri = ${eri}`);
        const er = expectedResults[eri];
        if (er.hasMenu) {
            for (const code in er.codeToText) {
                await H.contextClick(By.css(`.command-list .command-row:nth-child(${eri + 1})`));
                await H.waitVisible(By.css(`.command-menu`));
                const cssClass = commandMenuitemCode[code];
                await H.click(By.css(cssClass));
                await H.sleep(100);
                const gotText = await H.prop(By.css(`.command-row:nth-child(${eri + 1}) .command-text`), 'textContent');
                const expectedText = er.codeToText[code];
                assert(gotText == expectedText);
            }
        }
    }
});
