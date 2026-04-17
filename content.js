// --- 1. GLOBAL CACHE & TIMER ---
let cachedFeedHTML = null;
let isFetching = false;
let lastFetchTime = 0;
const CACHE_TIME_LIMIT = 10 * 60 * 1000; // 10 minutes in milliseconds

// Clear cache if user edits their list
chrome.storage.onChanged.addListener((changes) => {
    if (changes.sources) {
        cachedFeedHTML = null;
        if (window.location.pathname === '/') hijackFeed();
    }
});

// Function to force a fresh fetch
function forceRefresh() {
    cachedFeedHTML = null;
    lastFetchTime = 0;
    hijackFeed();
}

// --- 2. INJECT BULLETPROOF CSS ---
const style = document.createElement('style');
style.textContent = `
    ytd-browse[page-subtype="home"] ytd-rich-grid-renderer { display: none !important; }
    ytd-browse[page-subtype="home"] ytd-rich-section-renderer { display: none !important; }
    
    .custom-playlist-overlay {
        position: absolute; bottom: 8px; right: 8px; background: rgba(0, 0, 0, 0.8);
        color: white; padding: 4px 8px; border-radius: 4px;
        font-family: 'Roboto', Arial, sans-serif; font-size: 12px; font-weight: 500;
        display: flex; align-items: center; gap: 6px;
    }

    .custom-section-header {
        color: var(--yt-spec-text-primary, #fff); font-family: 'Roboto', Arial, sans-serif; 
        font-size: 22px; font-weight: 700; margin: 0; width: 100%;
    }

    .refresh-btn {
        background: transparent; border: 1px solid var(--yt-spec-text-secondary);
        color: var(--yt-spec-text-secondary); padding: 6px 16px; border-radius: 18px;
        cursor: pointer; font-family: 'Roboto', Arial, sans-serif; font-weight: 500;
        transition: all 0.2s ease;
    }
    .refresh-btn:hover { background: var(--yt-spec-10-percent-layer); color: var(--yt-spec-text-primary); }
`;
document.documentElement.appendChild(style);

// --- 3. MAIN HIJACK FUNCTION ---
async function hijackFeed() {
    if (window.location.pathname !== '/') {
        const existingFeed = document.getElementById('my-custom-feed');
        if (existingFeed) existingFeed.style.display = 'none';
        return;
    }

    if (!chrome.runtime?.id) return;

    const contentArea = await waitForElement('#primary');
    if (!contentArea) return;

    let customFeed = document.getElementById('my-custom-feed');
    if (!customFeed) {
        customFeed = document.createElement('div');
        customFeed.id = 'my-custom-feed';
        customFeed.style.cssText = `
            display: block; padding: 24px; padding-top: 80px; 
            width: 100%; box-sizing: border-box; background: var(--yt-spec-base-background); min-height: 100vh;
        `;
        contentArea.prepend(customFeed);
    }
    customFeed.style.display = 'block';

    const now = Date.now();

    // PERFORMANCE: Use cache ONLY if it exists AND is less than 10 minutes old
    if (cachedFeedHTML && (now - lastFetchTime < CACHE_TIME_LIMIT)) {
        customFeed.innerHTML = cachedFeedHTML;
        // Re-attach the refresh button click event
        const refreshBtn = document.getElementById('custom-refresh-btn');
        if (refreshBtn) refreshBtn.onclick = forceRefresh;
        return;
    }

    if (isFetching) return;
    isFetching = true;

    customFeed.innerHTML = '<h3 style="color:var(--yt-spec-text-secondary); padding:20px;">Fetching latest videos...</h3>';

    chrome.storage.sync.get({ sources: [] }, async (data) => {
        if (data.sources.length === 0) {
            customFeed.innerHTML = '<h2 class="custom-section-header">Your feed is empty. Add links in the extension popup.</h2>';
            isFetching = false;
            return;
        }

        const channels = data.sources.filter(s => s.type === 'channel');
        const playlists = data.sources.filter(s => s.type === 'playlist');

        let feedHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin: 10px 0 24px 0;">
                <h2 class="custom-section-header" style="width: auto;">Your Feed</h2>
                <button id="custom-refresh-btn" class="refresh-btn">↻ Refresh Feed</button>
            </div>
        `;

        const gridStyle = 'display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 20px; margin-bottom: 40px;';

        // --- STEP A: PLAYLISTS ---
        if (playlists.length > 0) {
            feedHTML += `<div style="${gridStyle}">`;
            playlists.forEach(pl => {
                feedHTML += `
                    <a href="/playlist?list=${pl.id}" style="display: flex; flex-direction: column; gap: 12px; text-decoration: none;">
                        <div style="position: relative;">
                            <img src="${pl.thumbnail}" style="width: 100%; border-radius: 12px; object-fit: cover; aspect-ratio: 16/9; background-color: #222;">
                            <div class="custom-playlist-overlay">
                                <svg height="16" viewBox="0 0 24 24" width="16" focusable="false" style="fill: white;"><path d="M22 7H2v1h20V7zm-9 5H2v-1h11v1zm0 4H2v-1h11v1zm2 3v-8l7 4-7 4z"></path></svg>
                                View full playlist
                            </div>
                        </div>
                        <div style="display: flex; flex-direction: column;">
                            <span style="color: var(--yt-spec-text-primary, #fff); font-family: 'Roboto', Arial, sans-serif; font-size: 16px; font-weight: 500; line-height: 2.2rem; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-overflow: ellipsis;">
                                ${pl.label.split(' : ')[1] || pl.label}
                            </span>
                            <span style="color: var(--yt-spec-text-secondary, #aaa); font-family: 'Roboto', Arial, sans-serif; font-size: 14px; margin-top: 4px;">
                                ${pl.label.split(' : ')[0] || ''}
                            </span>
                        </div>
                    </a>
                `;
            });
            feedHTML += `</div>`;
        }

        // --- STEP B: CHANNELS ---
        if (channels.length > 0) {
            const borderTop = playlists.length > 0 ? 'border-top: 1px solid var(--yt-spec-10-percent-layer); padding-top: 30px;' : '';
            feedHTML += `<h2 class="custom-section-header" style="${borderTop} margin-bottom: 24px;">Your Channels</h2><div style="${gridStyle}">`;

            let channelVideos = [];

            const fetchPromises = channels.map(async (source) => {
                try {
                    const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${source.id}`);
                    const text = await response.text();
                    const xml = new DOMParser().parseFromString(text, "text/xml");

                    const entries = xml.querySelectorAll("entry");
                    entries.forEach(entry => {
                        const media = entry.getElementsByTagNameNS('*', 'group')[0];
                        if (media) {
                            channelVideos.push({
                                title: entry.querySelector("title").textContent,
                                link: entry.querySelector("link").getAttribute("href"),
                                author: entry.querySelector("author name").textContent,
                                thumbnail: media.getElementsByTagNameNS('*', 'thumbnail')[0].getAttribute('url'),
                                date: new Date(entry.querySelector("published").textContent)
                            });
                        }
                    });
                } catch (error) {
                    console.error("Channel feed error: ", error);
                }
            });

            await Promise.all(fetchPromises);
            channelVideos.sort((a, b) => b.date - a.date);

            channelVideos.forEach(video => {
                feedHTML += `
                    <a href="${video.link}" style="display: flex; flex-direction: column; gap: 12px; text-decoration: none;">
                        <img src="${video.thumbnail}" style="width: 100%; border-radius: 12px; object-fit: cover; aspect-ratio: 16/9; background-color: #222;">
                        <div style="display: flex; flex-direction: column;">
                            <span style="color: var(--yt-spec-text-primary, #fff); font-family: 'Roboto', Arial, sans-serif; font-size: 16px; font-weight: 500; line-height: 2.2rem; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-overflow: ellipsis;">
                                ${video.title}
                            </span>
                            <span style="color: var(--yt-spec-text-secondary, #aaa); font-family: 'Roboto', Arial, sans-serif; font-size: 14px; margin-top: 4px;">
                                ${video.author}
                            </span>
                        </div>
                    </a>
                `;
            });
            feedHTML += `</div>`;
        }

        // Save data and mark the time
        cachedFeedHTML = feedHTML;
        lastFetchTime = Date.now();
        customFeed.innerHTML = feedHTML;

        // Attach event listener to the newly injected button
        document.getElementById('custom-refresh-btn').onclick = forceRefresh;

        isFetching = false;
    });
}

// --- 4. EVENT LISTENERS ---
window.addEventListener('yt-navigate-finish', hijackFeed);

if (document.body) {
    hijackFeed();
} else {
    document.addEventListener('DOMContentLoaded', hijackFeed);
}

function waitForElement(selector) {
    return new Promise(resolve => {
        if (document.querySelector(selector)) return resolve(document.querySelector(selector));
        const observer = new MutationObserver(() => {
            if (document.querySelector(selector)) {
                observer.disconnect();
                resolve(document.querySelector(selector));
            }
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });
    });
}