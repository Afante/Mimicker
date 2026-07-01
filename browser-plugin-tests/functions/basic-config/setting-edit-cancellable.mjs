import { invokeTests, Helper } from "../../common.mjs";
import { By } from 'selenium-webdriver';
import assert from 'assert';

await invokeTests(/** @param {Helper} H */ async H => {
    const [extensionWindow, contentWindow] = await H.driver.getAllWindowHandles();
    await H.switchTo().window(extensionWindow);
    await H.click(By.css('.gear-button'));
    await H.assertVisible(By.css('.settings-frame'));
    // Preserve old values.
    const oldPatterns = await H.prop(By.css('#enabled-url-patterns'), 'value');
    const oldPrefixes = await H.prop(By.css('#enabled-url-prefixes'), 'value');
    const oldEnabled  = await H.prop(By.css('#radio-status-enabled'), 'checked');
    const oldDisabled = await H.prop(By.css('#radio-status-disabled'), 'checked');
    
    // Add some text.
    await H.sendKeysTo(By.css('#enabled-url-patterns'), "AAA");
    // Add some text.
    await H.sendKeysTo(By.css('#enabled-url-prefixes'), "BBB");
    await H.click(By.css('#radio-status-disabled'));
    await H.click(By.css('#prefer-text-method'));
    // Close the setting dialog.
    await H.click(By.css('.settings-frame .close-settings'));
    await H.assertVisible(By.css('.settings-frame'), false);
    // Open the dialog again, and see, nothing changed.
    await H.click(By.css('.gear-button'));
    await H.assertVisible(By.css('.settings-frame'));
    
    // Preserve new values.
    const newPatterns = await H.prop(By.css('#enabled-url-patterns'), 'value');
    const newPrefixes = await H.prop(By.css('#enabled-url-prefixes'), 'value');
    const newEnabled  = await H.prop(By.css('#radio-status-enabled'), 'checked');
    const newDisabled = await H.prop(By.css('#radio-status-disabled'), 'checked');

    // Claim identical of old and new values.
    assert.strictEqual(oldPatterns, newPatterns);
    assert.strictEqual(oldPrefixes, newPrefixes);
    assert.strictEqual(oldEnabled,  newEnabled);
    assert.strictEqual(oldDisabled, newDisabled);

    // Close the setting dialog.
    await H.click(By.css('.settings-frame .close-settings'));
});
