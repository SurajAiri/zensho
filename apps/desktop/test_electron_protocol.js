const { app, protocol, net } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

app.whenReady().then(() => {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'zensho-media', privileges: { stream: true, bypassCSP: true, supportFetchAPI: true } }
  ]);
  
  protocol.handle('zensho-media', (req) => {
    let filePath = req.url.slice('zensho-media://'.length);
    filePath = decodeURIComponent(filePath);
    return net.fetch(pathToFileURL(filePath).href);
  });
  
  // Try to fetch a known file
  const testFile = __filename;
  fetch(`zensho-media://${testFile}`)
    .then(r => r.text())
    .then(text => {
       console.log("SUCCESS length:", text.length);
       app.quit();
    })
    .catch(err => {
       console.error("FAIL:", err);
       app.quit();
    });
});
