const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
    testDir: '.',
    outputDir: '../../target/ui-results',
    workers: 2,
    use: {
        channel: process.env.PW_CHANNEL || 'chrome',
        headless: true,
        viewport: { width: 1920, height: 1080 },
        launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] }
    }
});
