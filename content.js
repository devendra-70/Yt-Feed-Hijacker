// 1. INJECT BULLETPROOF CSS
// This CSS physically prevents YouTube's home grid from rendering,
// no matter how many times YouTube tries to rebuild it.
const style = document.createElement('style');
style.textContent = `
    /* Hide the native video grid ONLY on the homepage */
    ytd-browse[page-subtype="home"] ytd-rich-grid-renderer { 
        display: none !important; 
    }
    /* Hide the Shorts shelf */
    ytd-browse[page-subtype="home"] ytd-rich-section-renderer {
        display: none !important;
    }
`;
document.documentElement.appendChild(style);

// 2. MAIN HIJACK FUNCTION
async function hijackFeed() {
    // Only run if we are actually on the homepage
    if (window.location.pathname !== '/') {
        const existingFeed = document.getElementById('my-custom-feed');
        if (existingFeed) existingFeed.style.display = 'none';
        return;
    }

    // Wait for YouTube's main content area to exist
    const contentArea = await waitForElement('#primary');
    if (!contentArea) return;

    // Create or show our custom feed container
    let customFeed = document.getElementById('my-custom-feed');
    if (!customFeed) {
        customFeed = document.createElement('div');
        customFeed.id = 'my-custom-feed';
        customFeed.style.cssText = `
            display: grid; 
            grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); 
            gap: 20px; 
            padding: 24px;
            width: 100%;
            box-sizing: border-box;
            background: var(--yt-spec-base-background);
        `;
        // Insert our feed right at the top of the primary container
        contentArea.prepend(customFeed);
    }

    customFeed.style.display = 'grid';

    // Fetch the saved data
    chrome.storage.sync.get({ sources: [] }, async (data) => {
        if (data.sources.length === 0) {
            customFeed.innerHTML = '<h2 style="color:var(--yt-spec-text-primary); padding:20px; grid-column: 1 / -1;">Your feed is empty. Add a channel or playlist in the extension popup.</h2>';
            return;
        }

        customFeed.innerHTML = '<h3 style="color:var(--yt-spec-text-secondary); padding:20px; grid-column: 1 / -1;">Loading your custom feed...</h3>';
        let allVideos = [];

        // Fetch RSS feeds
        for (const source of data.sources) {
            try {
                const url = source.type === 'playlist'
                    ? `https://www.youtube.com/feeds/videos.xml?playlist_id=${source.id}`
                    : `https://www.youtube.com/feeds/videos.xml?channel_id=${source.id}`;

                const response = await fetch(url);
                const text = await response.text();
                const parser = new DOMParser();
                const xml = parser.parseFromString(text, "text/xml");

                const entries = xml.querySelectorAll("entry");
                entries.forEach(entry => {
                    const media = entry.getElementsByTagNameNS('*', 'group')[0];
                    if (!media) return;

                    allVideos.push({
                        title: entry.querySelector("title").textContent,
                        link: entry.querySelector("link").getAttribute("href"),
                        author: entry.querySelector("author name").textContent,
                        thumbnail: media.getElementsByTagNameNS('*', 'thumbnail')[0].getAttribute('url'),
                        date: new Date(entry.querySelector("published").textContent)
                    });
                });
            } catch (error) {
                console.error("Feed error: ", error);
            }
        }

        // Sort by newest
        allVideos.sort((a, b) => b.date - a.date);

        // Clear loading text
        customFeed.innerHTML = '';

        // Inject the video cards
        allVideos.forEach(video => {
            const card = document.createElement('div');
            card.style.cssText = 'display: flex; flex-direction: column; gap: 12px; cursor: pointer; text-decoration: none;';
            card.onclick = () => window.location.href = video.link;

            card.innerHTML = `
                <img src="${video.thumbnail}" style="width: 100%; border-radius: 12px; object-fit: cover; aspect-ratio: 16/9; background-color: #222;">
                <div style="display: flex; flex-direction: column;">
                    <span style="color: var(--yt-spec-text-primary, #fff); font-family: 'Roboto', Arial, sans-serif; font-size: 16px; font-weight: 500; line-height: 2.2rem; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-overflow: ellipsis;">
                        ${video.title}
                    </span>
                    <span style="color: var(--yt-spec-text-secondary, #aaa); font-family: 'Roboto', Arial, sans-serif; font-size: 14px; margin-top: 4px;">
                        ${video.author}
                    </span>
                </div>
            `;
            customFeed.appendChild(card);
        });
    });
}

// 3. EVENT LISTENERS
// Listen for YouTube's internal navigation events (so it works when you click the logo to go home)
window.addEventListener('yt-navigate-finish', hijackFeed);

// Run on initial load
if (document.body) {
    hijackFeed();
} else {
    document.addEventListener('DOMContentLoaded', hijackFeed);
}

// Helper function to safely wait for elements
function waitForElement(selector) {
    return new Promise(resolve => {
        if (document.querySelector(selector)) {
            return resolve(document.querySelector(selector));
        }
        const observer = new MutationObserver(() => {
            if (document.querySelector(selector)) {
                observer.disconnect();
                resolve(document.querySelector(selector));
            }
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });
    });
}