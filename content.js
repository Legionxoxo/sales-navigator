// Prevent duplicate listener registration
if (!window.salesNavScraperLoaded) {
    window.salesNavScraperLoaded = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === "scrape") {
            console.log("Sales Nav Scraper: Scraping started...");
            try {
                const results = scrapeData();
                console.log("Sales Nav Scraper: Found", results.length, "profiles");
                console.log("Sales Nav Scraper: Results:", results);

                if (results.length > 0) {
                    downloadCSV(results);
                }
                sendResponse({ count: results.length });
            } catch (error) {
                console.error("Sales Nav Scraper: Error during scraping:", error);
                sendResponse({ count: 0, error: error.message });
            }
        }
        return true;
    });
}

/**
 * Parse a full name into first, middle, and last name components
 */
function parseName(fullName) {
    const parts = fullName.trim().split(/\s+/);

    if (parts.length === 1) {
        return { firstName: parts[0], middleName: "", lastName: "" };
    } else if (parts.length === 2) {
        return { firstName: parts[0], middleName: "", lastName: parts[1] };
    } else {
        // First name is first part, last name is last part, middle is everything in between
        const firstName = parts[0];
        const lastName = parts[parts.length - 1];
        const middleName = parts.slice(1, -1).join(" ");
        return { firstName, middleName, lastName };
    }
}

function scrapeData() {
    const profiles = [];

    console.log("Sales Nav Scraper: Looking for search results container...");

    const searchContainer = document.querySelector('#search-results-container');
    if (!searchContainer) {
        console.log("Sales Nav Scraper: Search container not found!");
        return profiles;
    }

    const listItems = searchContainer.querySelectorAll('ol.artdeco-list > li.artdeco-list__item');
    console.log("Sales Nav Scraper: Found", listItems.length, "result items");

    listItems.forEach((item, index) => {
        try {
            // ==================== NAME ====================
            const nameNode = item.querySelector('span[data-anonymize="person-name"]');
            if (!nameNode) {
                console.log(`Sales Nav Scraper: Item ${index} - No name found, skipping`);
                return;
            }

            const rawName = nameNode.innerText.trim();
            if (!rawName || rawName.length < 2) return;

            const { firstName, middleName, lastName } = parseName(rawName);

            // ==================== PROFILE LINK ====================
            let accountLink = "";
            const profileLinkNode = item.querySelector('a[data-control-name="view_lead_panel_via_search_lead_name"]');
            if (profileLinkNode) {
                let href = profileLinkNode.href || "";
                // Clean the URL - remove query params
                if (href.includes('?')) {
                    href = href.split('?')[0];
                }
                accountLink = href;
            }

            // ==================== COMPANY NAME ====================
            let companyName = "";

            // Method 1: Try to get linked company
            const companyLinkNode = item.querySelector('a[data-anonymize="company-name"]');
            if (companyLinkNode) {
                companyName = companyLinkNode.innerText.trim();
                console.log(`Sales Nav Scraper: Item ${index} - Found linked company: "${companyName}"`);
            }

            // Method 2: If no linked company, extract from subtitle text
            if (!companyName) {
                const subtitleNode = item.querySelector('.artdeco-entity-lockup__subtitle');
                if (subtitleNode) {
                    // Get all text nodes and elements in subtitle
                    const subtitleText = subtitleNode.innerText;

                    // The subtitle format is typically: "Job Title · Company Name"
                    // The middot (·) is the separator
                    const parts = subtitleText.split('·');

                    if (parts.length >= 2) {
                        // Company name is typically after the first middot
                        // But we need to clean it up (remove any additional separators or whitespace)
                        let rawCompany = parts[1].trim();

                        // Remove any trailing content that might be from nested elements
                        // Sometimes there are buttons or other elements
                        rawCompany = rawCompany.split('\n')[0].trim();

                        companyName = rawCompany;
                        console.log(`Sales Nav Scraper: Item ${index} - Found non-linked company: "${companyName}"`);
                    }
                }
            }

            // Method 3: Fallback - look for any text after the title span in subtitle
            if (!companyName) {
                const subtitleNode = item.querySelector('.artdeco-entity-lockup__subtitle');
                if (subtitleNode) {
                    // Clone the node and remove the title span to get remaining text
                    const clone = subtitleNode.cloneNode(true);
                    const titleSpan = clone.querySelector('[data-anonymize="title"]');
                    if (titleSpan) {
                        titleSpan.remove();
                    }
                    // Remove separators
                    const separators = clone.querySelectorAll('.separator--middot');
                    separators.forEach(sep => sep.remove());

                    // Get the remaining text
                    const remainingText = clone.innerText.trim();
                    if (remainingText && remainingText.length > 0) {
                        companyName = remainingText.split('\n')[0].trim();
                        console.log(`Sales Nav Scraper: Item ${index} - Found company via fallback: "${companyName}"`);
                    }
                }
            }

            // ==================== TIME IN ROLE ====================
            let timeInRole = "";
            const metadataNode = item.querySelector('.artdeco-entity-lockup__metadata');
            if (metadataNode) {
                const metadataText = metadataNode.innerText;
                // Format is typically: "X years Y months in role | X years Y months in company"
                // We want just the "time in role" part
                const match = metadataText.match(/(.+?)\s*in role/i);
                if (match) {
                    timeInRole = match[1].trim() + " in role";
                } else {
                    // If no "in role" text, just take the first part before pipe
                    const parts = metadataText.split('|');
                    if (parts.length > 0) {
                        timeInRole = parts[0].trim();
                    }
                }
            }

            console.log(`Sales Nav Scraper: Item ${index} - Name: "${firstName} ${middleName} ${lastName}", Company: "${companyName}", Time in Role: "${timeInRole}"`);

            // Avoid duplicates based on link
            const existingProfile = profiles.find(p => p.accountLink === accountLink && accountLink !== "");
            if (!existingProfile) {
                profiles.push({
                    firstName,
                    middleName,
                    lastName,
                    companyName,
                    timeInRole,
                    accountLink
                });
            }
        } catch (err) {
            console.error(`Sales Nav Scraper: Error processing item ${index}:`, err);
        }
    });

    return profiles;
}

function downloadCSV(data) {
    if (!data || data.length === 0) return;

    const headers = ["First Name", "Middle Name", "Last Name", "Company Name", "Time in Role", "Sales Navigator Link"];
    const csvRows = [];
    csvRows.push(headers.join(","));

    data.forEach(row => {
        const safe = (text) => `"${(text || "").replace(/"/g, '""')}"`;

        const values = [
            safe(row.firstName),
            safe(row.middleName),
            safe(row.lastName),
            safe(row.companyName),
            safe(row.timeInRole),
            safe(row.accountLink)
        ];
        csvRows.push(values.join(","));
    });

    const csvContent = csvRows.join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.setAttribute("href", url);
    const timestamp = new Date().toISOString().slice(0, 19).replace(/[:.]/g, '-');
    link.setAttribute("download", `sales_nav_leads_${timestamp}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);

    console.log("Sales Nav Scraper: CSV downloaded successfully");
}
