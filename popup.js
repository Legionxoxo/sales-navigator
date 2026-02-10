document.getElementById('scrapeBtn').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab.url || !tab.url.includes("linkedin.com/sales")) {
    document.getElementById('status').innerText = "Please open Sales Navigator first.";
    return;
  }

  document.getElementById('status').innerText = "Scraping...";

  // First, try to inject the content script in case it wasn't loaded
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js']
    });
  } catch (e) {
    // Script might already be injected, continue
    console.log("Script injection skipped or already injected:", e.message);
  }

  // Small delay to ensure script is ready
  setTimeout(() => {
    chrome.tabs.sendMessage(tab.id, { action: "scrape" }, (response) => {
      if (chrome.runtime.lastError) {
        document.getElementById('status').innerText = "Error: " + chrome.runtime.lastError.message;
        console.error(chrome.runtime.lastError);
      } else {
        if (response && response.count !== undefined) {
          if (response.count > 0) {
            document.getElementById('status').innerText = `Found ${response.count} profiles. CSV Downloaded.`;
          } else {
            document.getElementById('status').innerText = "No profiles found. Scroll down to load results and try again.";
          }
        } else {
          document.getElementById('status').innerText = "No response. Try refreshing the page.";
        }
      }
    });
  }, 300);
});
