import { install, detectBrowserPlatform, Browser, computeExecutablePath } from '@puppeteer/browsers';
import * as https from 'https';
import * as http from 'http';
import * as fs from 'fs';
import { Builder, until, By } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import { dirname, join, normalize, resolve as resolvePath, extname } from 'path';
import { fileURLToPath } from 'url';
import os from 'os';
import assert from 'assert';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const Settings = {
    extensionURL: 'chrome-extension://hiblnbjeegeegjjmkhcapbnpniaikcjp/dialogs/panel.html'
};

const findLastBuildId = () => {
    return new Promise((resolve, reject) => {
        const p = new Promise((http_resolve, http_reject) => {
            const req = https.get(
                'https://googlechromelabs.github.io/chrome-for-testing/latest-versions-per-milestone-with-downloads.json',
                (res) => {
                    console.log(res);
                    res.setEncoding('utf8');
                    const chunks = [];
                    res.on('data', chunk => chunks.push(chunk));
                    res.on('end', () => http_resolve(chunks.join('')));
                }
            );
            req.on('error', e => http_reject(e));
            req.end();
        });
        p.then(jsontext => {
            const resjson = JSON.parse(jsontext);
            const milestones = resjson.milestones;
            const max_milestone = Math.max(...Object.keys(milestones).map(v => parseInt(v)));
            const latest = milestones[max_milestone];
            resolve(latest.version);
        });
        p.catch(e => reject(e));
    });
};

const getChromeDriver = async () => {

    let chromePath;

    try {
        const lastChromeVersion = await findLastBuildId();
        const platform = detectBrowserPlatform();
        const result = await install({
            browser: Browser.CHROME,
            buildId: lastChromeVersion,
            platform: platform,
            cacheDir: os.tmpdir(),
            downloadProgressCallback: (downloadedBytes, totalBytes) => {
                process.stdout.write(`\rDownloading ... ${downloadedBytes} of ${totalBytes} bytes.`);
                if (downloadedBytes == totalBytes)
                    process.stdout.write('\n');
            }
        });
        chromePath = result.executablePath;
    } catch (e) {
        chromePath = computeExecutablePath({
            browser: 'chrome',
            buildId: 'latest',
            cacheDir: os.tmpdir()
        });
    }

    const options = new chrome.Options();
    options.addArguments(`--load-extension=` + normalize(join(__dirname, '..', 'browser-plugin')));
    options.addArguments('--disable-infobars');
    // options.addArguments('--headless=new');
    options.setChromeBinaryPath(chromePath);

    const driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();

    return driver;
};

let WAIT_TIMEOUT_MS = 1000;
const waitingScope = (wait_ms, callfunc) => {
    const old_wait_ms = WAIT_TIMEOUT_MS;
    WAIT_TIMEOUT_MS = wait_ms;
    const ret = callfunc();
    WAIT_TIMEOUT_MS = old_wait_ms;
    return ret;
}

const waitElement = (driver, by) => {
    return driver.wait(until.elementLocated(by), WAIT_TIMEOUT_MS);
};

const waitElements = (driver, by) => {
    return driver.wait(until.elementsLocated(by), WAIT_TIMEOUT_MS);
};

const waitResolve = (resolveValue = undefined, timeoutMS = 200) => {
    return new Promise((resolve, reject) => {
        setTimeout(() => resolve(resolveValue), timeoutMS);
    });
};

const urlFromFullPath = (path) => {
    return 'file://' + resolvePath(path).replace(/\\/g, '/');
};

const output_log = (depth, msg) => {
    const e = new Error();
    const stacks = e.stack.split(/\n/);
    const parts = stacks[depth].split('/');
    console.log(`[${parts[parts.length - 1]}] ${msg}`);
};

class Helper {
    #suppressLog;
    constructor(driver) {
        /** @type {WebDriver} */
        this.driver = driver;
        this.#suppressLog = false;
        this.server = null;
    }

    #prepareServer() {
        if (this.server == null) {
            this.server = new LocalHttpServer();
            output_log(2, "Started local HTTP server.");
        }
    }

    serverHome() {
        this.#prepareServer();
        return `http://${this.server.host}:${this.server.port}`;
    }

    close() {
        if (this.server) {
            this.server.close();
            this.server = null;
            output_log(2, "Closed local HTTP server.");
        }
    }

    setSuppressLog(suppress) {
        this.#suppressLog = suppress;
    }

    sleep(ms) {
        return new Promise((resolve) => {
            setTimeout(resolve, ms);
        });
    }

    async get(url) {
        return this.driver.get(url);
    }

    async find(by) {
        return await waitElement(this.driver, by);
    }

    async finds(by) {
        return await waitElements(this.driver, by);
    }

    async prop(by, propName) {
        const elem = await waitElement(this.driver, by);
        return await elem.getProperty(propName).then(v => {
            if (!this.#suppressLog)
                output_log(5, `Got property ${propName}'s value: ${v}`);
            return waitResolve(v);
        }).catch(e => Promise.reject(e));
    }

    async titleIs(text) {
        return await this.driver.wait(until.titleIs(text), 1000).then(() => {
            if (!this.#suppressLog)
                output_log(5, `Confirmed page title is: ${text}`);
            return waitResolve();
        }).catch(e => Promise.reject(e));
    }

    async click(by) {
        return await waitElement(this.driver, by).then(elem => elem.click()).then(() => {
            if (!this.#suppressLog)
                output_log(5, `Clicked: ${by}`);
            return waitResolve();
        }).catch(e => Promise.reject(e));
    }

    async sendKeysTo(by, texts) {
        return await waitElement(this.driver, by).then(elem => elem.sendKeys(texts)).then(() => {
            if (!this.#suppressLog)
                output_log(5, `Sent ${texts} to ${by}.`);
            return waitResolve();
        }).catch(e => Promise.reject(e));
    }

    async execScript(script, ...arg) {
        return await this.driver.executeScript(script, ...arg)
    }

    async contextClick(by) {
        const actions = this.driver.actions({async: true});
        return await actions.contextClick(await this.find(by)).perform();
    }

    switchTo() {
        return this.driver.switchTo();
    }

    async assertVisible(by, isTrue = true) {
        const elem = await waitElement(this.driver, by);
        const displayed = await elem.isDisplayed();
        assert(displayed == isTrue);
    }

    async waitVisible(by, isTrue = true) {
        const elem = await waitElement(this.driver, by);
        await this.driver.wait(
            isTrue ? until.elementIsVisible(elem) : until.elementIsNotVisible(elem),
            WAIT_TIMEOUT_MS
        );
    }

    async waitExists(by, isTrue = true) {
        await this.driver.wait(
            () => {
                return this.driver.findElements(by).then(elems => {
                    const exists = elems.length > 0;
                    if (isTrue)
                        return exists;
                    return !exists;
                });
            },
            WAIT_TIMEOUT_MS
        );
    }
}

const ordinaryInitialSetup = async (driver) => {
    const H = new Helper(driver);
    H.setSuppressLog(true);
    await driver.get(Settings.extensionURL);
    await H.click(By.css('.gear-button'));
    await H.click(By.css('#radio-status-enabled'));
    await H.sendKeysTo(By.css('#enabled-url-prefixes'), "file:///\nhttp://");
    await H.sendKeysTo(By.css('#enabled-url-patterns'), "file:/+\nabout:blank");
    await H.click(By.css('.settings-frame .save-settings'));
};

const invokeTests = async (testFunc) => {
    const driver = await getChromeDriver();
    const H = new Helper(driver);
    try {
        await ordinaryInitialSetup(driver);
        await H.switchTo().newWindow('tab');
        await testFunc(H);
    } catch (error) {
        console.error('Test failed:', error);
    } finally {
        H.close();
        await driver.quit();
    }
};

class LocalHttpServer {
    constructor() {
        this.server = http.createServer((req, res) => {
            let req_url = req.url;
            if (req_url == '/')
                req_url = '/index.html';
            let filePath = __dirname + req_url;
            
            const extName = String(extname(filePath)).toLowerCase();
            const mimeTypes = {
                '.html': 'text/html',
                '.js': 'text/javascript',
                '.css': 'text/css',
                '.json': 'application/json',
                '.png': 'image/png',
                '.jpg': 'image/jpg',
                '.gif': 'image/gif',
                '.svg': 'image/svg+xml',
            };

            const contentType = mimeTypes[extName] || 'application/octet-stream';

            fs.readFile(filePath, (error, content) => {
                if (error) {
                    if (error.code === 'ENOENT') {
                        res.writeHead(404);
                        res.end('404 Not Found');
                    } else {
                        res.writeHead(500);
                        res.end('500 Server Error');
                    }
                } else {
                    res.writeHead(200, { 'Content-Type': contentType });
                    res.end(content, 'utf-8');
                }
            });
        });
        this.host = '127.127.127.127';
        this.port = 2000;
        this.server.on('error', (e) => {
            if (e.code === 'EADDRINUSE') {
                this.port += 1;
                console.error('Address in use, try another after 250 ms...');
                setTimeout(() => {
                    this.server.close();
                    this.server.listen(this.port, this.host);
                }, 250);
            }
        });
        this.server.listen(this.port);
    }

    close() {
        this.server.close()
    }
}

const commandMenuitemCode = {
    C: ".command-menuitem.prefer-CSS",
    X: ".command-menuitem.prefer-XPATH",
    T: ".command-menuitem.prefer-Text",
    M: ".command-menuitem.modify-method",
    I: ".command-menuitem.remove-following-page-transition",
    B: ".command-menuitem.select-before",
    A: ".command-menuitem.select-after",
};

export {
    Settings,
    getChromeDriver,
    waitElement,
    Helper,
    ordinaryInitialSetup,
    invokeTests,
    urlFromFullPath,
    waitingScope,
    commandMenuitemCode,
    __dirname as __testroot,
    LocalHttpServer
};