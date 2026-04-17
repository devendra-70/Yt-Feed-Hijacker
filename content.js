// 1. INJECT BULLETPROOF CSS
const style = document.createElement('style');
style.textContent = `
    ytd-browse[page-subtype="home"] ytd-rich-grid-renderer { display: none !important; }
    ytd-browse[page-subtype="home"] ytd-rich-section-renderer { display: none !important; }
    
    .custom-playlist-overlay {
        position: absolute;
        bottom: 8px;
        right: 8px;
        background: rgba(0, 0, 0, 0.8);
        color: white;
        padding: 4px 8px;
        border-radius: 4px;
        font-family: 'Roboto', Arial, sans-serif;
        font-size: 12px;
        font-weight: 500;
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .custom-section-header {
        color: var(--yt-spec-text-primary, #fff);
        font-family: 'Roboto', Arial, sans-serif;
        font-size: 22px;
        font-weight: 700;
        margin: 10px 0 24px 0;
        width: 100%;
    }
`;
document.documentElement.appendChild(style);

// 2. MAIN HIJACK FUNCTION
async function hijackFeed() {
    if (window.location.pathname !== '/') {
        const existingFeed = document.getElementById('my-custom-feed');
        if (existingFeed) existingFeed.style.display = 'none';
        return;
    }

    const contentArea = await waitForElement('#primary');
    if (!contentArea) return;

    let customFeed = document.getElementById('my-custom-feed');
    if (!customFeed) {
        customFeed = document.createElement('div');
        customFeed.id = 'my-custom-feed';
        customFeed.style.cssText = `
            display: block; 
            padding: 24px;
            padding-top: 80px; 
            width: 100%;
            box-sizing: border-box;
            background: var(--yt-spec-base-background);
            min-height: 100vh;
        `;
        contentArea.prepend(customFeed);
    }

    customFeed.style.display = 'block';

    chrome.storage.sync.get({ sources: [] }, async (data) => {
        if (data.sources.length === 0) {
            customFeed.innerHTML = '<h2 class="custom-section-header">Your feed is empty. Add links in the extension popup.</h2>';
            return;
        }

        customFeed.innerHTML = '<h3 style="color:var(--yt-spec-text-secondary); padding:20px;">Loading your custom feed...</h3>';

        const channels = data.sources.filter(s => s.type === 'channel');
        const playlists = data.sources.filter(s => s.type === 'playlist');

        let feedHTML = '';
        const gridStyle = 'display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 20px; margin-bottom: 40px;';

        // --- STEP A: RENDER PLAYLISTS SECTION ---
        if (playlists.length > 0) {
            feedHTML += `<h2 class="custom-section-header">Your Playlists</h2>`;
            feedHTML += `<div style="${gridStyle}">`;

            playlists.forEach(pl => {
                // FIX: Replaced div with an <a> tag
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

        // --- STEP B: FETCH AND RENDER CHANNELS SECTION ---
        if (channels.length > 0) {
            const borderTop = playlists.length > 0 ? 'border-top: 1px solid var(--yt-spec-10-percent-layer); padding-top: 30px;' : '';
            feedHTML += `<h2 class="custom-section-header" style="${borderTop}">Your Channels</h2>`;
            feedHTML += `<div style="${gridStyle}">`;

            let channelVideos = [];
            for (const source of channels) {
                try {
                    const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${source.id}`);
                    const text = await response.text();
                    const xml = new DOMParser().parseFromString(text, "text/xml");

                    const entries = xml.querySelectorAll("entry");
                    entries.forEach(entry => {
                        const media = entry.getElementsByTagNameNS('*', 'group')[0];
                        if (!media) return;

                        channelVideos.push({
                            title: entry.querySelector("title").textContent,
                            link: entry.querySelector("link").getAttribute("href"),
                            author: entry.querySelector("author name").textContent,
                            thumbnail: media.getElementsByTagNameNS('*', 'thumbnail')[0].getAttribute('url'),
                            date: new Date(entry.querySelector("published").textContent)
                        });
                    });
                } catch (error) {
                    console.error("Channel feed error: ", error);
                }
            }

            channelVideos.sort((a, b) => b.date - a.date);

            channelVideos.forEach(video => {
                // FIX: Replaced div with an <a> tag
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

        customFeed.innerHTML = feedHTML;
    });
}

// 3. EVENT LISTENERS
window.addEventListener('yt-navigate-finish', hijackFeed);

if (document.body) {
    hijackFeed();
} else {
    document.addEventListener('DOMContentLoaded', hijackFeed);
}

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