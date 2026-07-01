import { invokeTests, Helper } from "../../common.mjs";

await invokeTests(/** @param {Helper} H */ async H => {
    const [extensionWindow, contentWindow] = await H.driver.getAllWindowHandles();
    await H.switchTo().window(extensionWindow);
    await H.titleIs('Mimicker (Record and replay user operations.)');
});
