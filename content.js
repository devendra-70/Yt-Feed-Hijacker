// --- 1. GLOBAL STATE & CONFIG ---
let cachedFeedHTML = null;
let isFetching = false;
let lastFetchTime = 0;
const CACHE_TIME_LIMIT = 10 * 60 * 1000; // 10 Minutes
let globalUnshuffledVideos = [];

// Monitor changes to settings/sources to trigger a rebuild
chrome.storage.onChanged.addListener((changes) => {
    if (changes.sources || changes.vidLimit || changes.pinnedVideos) {
        cachedFeedHTML = null;
        if (window.location.pathname === '/') hijackFeed();
    }
});

function forceRefresh() {
    cachedFeedHTML = null;
    lastFetchTime = 0;
    hijackFeed();
}

// --- 2. DYNAMIC GRID RENDERER ---
// Updates ONLY the channels section without a full page wipe
function refreshChannelsGridOnly(newlyAddedVideos = [], targetChannelId = null) {
    chrome.storage.sync.get({ sources: [], vidLimit: 15 }, (data) => {
        chrome.storage.local.get({ localVideoDB: {}, hiddenLinks: [], visitedLinks: [] }, (localData) => {
            const channels = data.sources.filter(s => s.type === 'channel');
            globalUnshuffledVideos = [];

            channels.forEach(source => {
                let dbVideos = localData.localVideoDB[source.id] || [];
                let validVideos = dbVideos.filter(v => !localData.hiddenLinks.includes(v.link));

                let selectedForChannel = [];

                // Logic to pin newly scraped videos to the top of their channel's pool
                if (source.id === targetChannelId && newlyAddedVideos.length > 0) {
                    let prioritized = validVideos.filter(v => newlyAddedVideos.some(n => n.id === v.id));
                    let others = validVideos.filter(v => !newlyAddedVideos.some(n => n.id === v.id));
                    others = others.sort(() => Math.random() - 0.5);
                    selectedForChannel = [...prioritized, ...others].slice(0, data.vidLimit);
                } else {
                    validVideos = validVideos.sort(() => Math.random() - 0.5);
                    selectedForChannel = validVideos.slice(0, data.vidLimit);
                }

                globalUnshuffledVideos.push(...selectedForChannel);

                // Update the Progress Ring
                const ringElement = document.querySelector(`.avatar-ring[data-channel="${source.id}"]`);
                if (ringElement) {
                    const watchedVideos = selectedForChannel.filter(v => localData.visitedLinks.includes(v.link)).length;
                    const progressPercent = selectedForChannel.length === 0 ? 0 : (watchedVideos / selectedForChannel.length) * 100;
                    ringElement.style.background = `conic-gradient(#ff0000 ${progressPercent}%, var(--yt-spec-10-percent-layer) 0deg)`;
                }
            });

            // Global display logic
            let finalGridVideos = [];
            if (newlyAddedVideos.length > 0) {
                let prioritizedGlobal = globalUnshuffledVideos.filter(v => newlyAddedVideos.some(n => n.id === v.id));
                let othersGlobal = globalUnshuffledVideos.filter(v => !newlyAddedVideos.some(n => n.id === v.id)).sort(() => Math.random() - 0.5);
                finalGridVideos = [...prioritizedGlobal, ...othersGlobal];
            } else {
                finalGridVideos = globalUnshuffledVideos.sort(() => Math.random() - 0.5);
            }

            const gridContainer = document.getElementById('channel-video-grid-container');
            if (gridContainer) {
                gridContainer.innerHTML = renderVideoGrid(finalGridVideos, localData.visitedLinks);
            }

            const customFeed = document.getElementById('my-custom-feed');
            if (customFeed) cachedFeedHTML = customFeed.innerHTML;
        });
    });
}

function renderVideoGrid(videos, visitedLinks) {
    let html = `<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 20px; margin-bottom: 40px;">`;
    videos.forEach(video => {
        const isWatched = visitedLinks.includes(video.link);
        const opacity = isWatched ? '0.5' : '1';

        html += `
            <div class="custom-video-wrapper" style="position: relative; transition: opacity 0.2s; opacity: ${opacity};">
                <button class="not-interested-btn" data-link="${video.link}">✕ Not Interested</button>
                <a href="${video.link}" class="custom-video-link" style="display: flex; flex-direction: column; gap: 12px; text-decoration: none;">
                    <div style="position: relative;">
                        <img src="${video.thumbnail}" style="width: 100%; border-radius: 12px; object-fit: cover; aspect-ratio: 16/9; background-color: #222;">
                    </div>
                    <div style="display: flex; flex-direction: column;">
                        <span style="color: var(--yt-spec-text-primary, #fff); font-family: 'Roboto', Arial, sans-serif; font-size: 16px; font-weight: 500; line-height: 2.2rem; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-overflow: ellipsis;">
                            ${video.title}
                        </span>
                        <span style="color: var(--yt-spec-text-secondary, #aaa); font-family: 'Roboto', Arial, sans-serif; font-size: 14px; margin-top: 4px;">
                            ${video.author}
                        </span>
                    </div>
                </a>
            </div>
        `;
    });
    return html + `</div>`;
}

// --- 3. INJECT STYLES ---
const style = document.createElement('style');
style.textContent = `
    ytd-browse[page-subtype="home"] ytd-rich-grid-renderer { display: none !important; }
    ytd-browse[page-subtype="home"] ytd-rich-section-renderer { display: none !important; }
    
    .custom-playlist-overlay { position: absolute; bottom: 8px; right: 8px; background: rgba(0, 0, 0, 0.8); color: white; padding: 4px 8px; border-radius: 4px; font-family: 'Roboto', Arial, sans-serif; font-size: 12px; font-weight: 500; display: flex; align-items: center; gap: 6px; }
    .custom-section-header { color: var(--yt-spec-text-primary, #fff); font-family: 'Roboto', Arial, sans-serif; font-size: 22px; font-weight: 700; margin: 0; }
    .icon-btn { background: transparent; border: 1px solid var(--yt-spec-text-secondary); color: var(--yt-spec-text-secondary); padding: 6px 16px; border-radius: 18px; cursor: pointer; font-family: 'Roboto', Arial, sans-serif; font-weight: 500; transition: all 0.2s ease; display: flex; align-items: center; gap: 6px; }
    .icon-btn:hover { background: var(--yt-spec-10-percent-layer); color: var(--yt-spec-text-primary); }
    
    .channel-scroll-row { display: flex; gap: 24px; overflow-x: auto; margin-bottom: 24px; padding-bottom: 12px; }
    .channel-scroll-row::-webkit-scrollbar { height: 8px; }
    .channel-scroll-row::-webkit-scrollbar-thumb { background: var(--yt-spec-10-percent-layer); border-radius: 4px; }
    .channel-avatar-wrapper { display: flex; flex-direction: column; align-items: center; text-decoration: none; gap: 8px; min-width: 72px; cursor: pointer; position: relative; }
    .avatar-ring { position: relative; width: 72px; height: 72px; border-radius: 50%; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .avatar-img { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; border: 4px solid var(--yt-spec-base-background); }
    .channel-name-txt { color: var(--yt-spec-text-primary); font-family: 'Roboto', sans-serif; font-size: 12px; text-align: center; width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    .not-interested-btn { position: absolute; top: 8px; right: 8px; background: rgba(0,0,0,0.85); color: white; border: none; border-radius: 4px; padding: 6px 12px; font-size: 12px; cursor: pointer; font-weight: bold; z-index: 10; opacity: 0; transition: opacity 0.2s; transition-delay: 0s; }
    .custom-video-wrapper:hover .not-interested-btn { opacity: 1; transition-delay: 1s; }
    .not-interested-btn:hover { background: #cc0000; }

    .fetch-more-container { position: absolute; top: 0; left: 0; right: 0; bottom: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.7); border-radius: 50%; opacity: 0; visibility: hidden; transition: opacity 0.2s, visibility 0.2s; transition-delay: 1s; z-index: 5; }
    .channel-avatar-wrapper:hover .fetch-more-container { opacity: 1; visibility: visible; }
    .fetch-btn { background: #cc0000; color: white; border: none; border-radius: 4px; padding: 6px 8px; font-size: 11px; cursor: pointer; font-weight: bold; }
    .fetch-btn:hover { background: #ff0000; }
`;
document.documentElement.appendChild(style);

// --- 4. DEEP SEARCH SCRAPER ENGINE ---
function generateDeepSearchQuery() {
    const queryTypes = [
        () => {
            const words = ['the', 'how', 'best', 'review', 'vlog', 'test', 'real', 'update', 'tour', 'first', 'why'];
            return `${words[Math.floor(Math.random()*words.length)]} ${Math.floor(Math.random()*(2024-2012+1))+2012}`;
        },
        () => {
            const words = ['part', 'ep', 'episode', 'vlog'];
            return `${words[Math.floor(Math.random()*words.length)]} ${Math.floor(Math.random()*100)+1}`;
        },
        () => {
            const words = ['things', 'ways', 'tips', 'tricks', 'secrets', 'reasons', 'mistakes', 'facts'];
            return `${Math.floor(Math.random()*50)+2} ${words[Math.floor(Math.random()*words.length)]}`;
        }
    ];
    return queryTypes[Math.floor(Math.random()*queryTypes.length)]();
}

async function scrapeChannelVideos(channelId) {
    try {
        const fetchScrapes = [1, 2, 3].map(async () => {
            const query = generateDeepSearchQuery();
            const res = await fetch(`https://www.youtube.com/channel/${channelId}/search?query=${encodeURIComponent(query)}`);
            const text = await res.text();
            const dataMatch = text.match(/ytInitialData[ =]+(\{.*?\});<\/script>/) || text.match(/window\["ytInitialData"\] = (\{.*?\});/);
            let videos = [];

            if (dataMatch) {
                const json = JSON.parse(dataMatch[1]);
                function findVideos(obj) {
                    if (!obj) return;
                    if (obj.videoRenderer && obj.videoRenderer.lengthText) {
                        const duration = obj.videoRenderer.lengthText.simpleText || "";
                        if (duration.startsWith("0:") && duration.split(":").length === 2) return; // Anti-Shorts check

                        const vr = obj.videoRenderer;
                        videos.push({
                            id: vr.videoId, title: vr.title?.runs[0]?.text || "Unknown",
                            link: `https://www.youtube.com/watch?v=${vr.videoId}`,
                            author: vr.ownerText?.runs[0]?.text || "Unknown",
                            thumbnail: vr.thumbnail?.thumbnails?.slice(-1)[0]?.url || "",
                            date: Date.now() - (Math.random() * 100000000000)
                        });
                    } else if (Array.isArray(obj)) { obj.forEach(findVideos); }
                    else if (typeof obj === 'object') { Object.values(obj).forEach(findVideos); }
                }
                findVideos(json);
            }
            return videos;
        });
        const results = await Promise.all(fetchScrapes);
        return [...results[0], ...results[1], ...results[2]];
    } catch(e) { return []; }
}

// --- 5. EVENT DELEGATION (CAPTURE PHASE) ---
document.addEventListener('click', async (e) => {
    // A. Not Interested Logic
    if (e.target.classList.contains('not-interested-btn')) {
        e.preventDefault(); e.stopPropagation();
        const linkToHide = e.target.getAttribute('data-link');
        chrome.storage.local.get({ hiddenLinks: [] }, (data) => {
            const hidden = data.hiddenLinks;
            if (!hidden.includes(linkToHide)) {
                hidden.push(linkToHide);
                chrome.storage.local.set({ hiddenLinks: hidden });
            }
        });
        e.target.closest('.custom-video-wrapper').style.display = 'none';
        return;
    }

    // B. Fetch More Logic
    if (e.target.classList.contains('fetch-btn')) {
        e.preventDefault(); e.stopPropagation();
        const channelId = e.target.getAttribute('data-id');
        e.target.textContent = "...";
        e.target.style.background = "#555";

        const newVideos = await scrapeChannelVideos(channelId);

        chrome.storage.local.get({ localVideoDB: {} }, (data) => {
            let db = data.localVideoDB;
            if (!db[channelId]) db[channelId] = [];
            const existingLinks = new Set(db[channelId].map(v => v.link));

            let newlyAddedToDB = [];
            newVideos.forEach(v => {
                if (!existingLinks.has(v.link)) {
                    db[channelId].push(v);
                    newlyAddedToDB.push(v);
                }
            });

            if (db[channelId].length > 1500) db[channelId] = db[channelId].slice(db[channelId].length - 1500);

            chrome.storage.local.set({ localVideoDB: db }, () => {
                let added = newlyAddedToDB.length;
                e.target.textContent = added === 0 ? "+0 (Retry)" : `+${added}`;
                e.target.style.background = added === 0 ? "#ff8800" : "#008800";

                refreshChannelsGridOnly(newlyAddedToDB, channelId);
                setTimeout(() => { e.target.textContent = "Fetch"; e.target.style.background = "#cc0000"; }, 2000);
            });
        });
        return;
    }

    // C. Visit Tracker
    const linkElement = e.target.closest('a.custom-video-link');
    if (linkElement && window.location.pathname === '/') {
        const href = linkElement.getAttribute('href');
        chrome.storage.local.get({ visitedLinks: [] }, (data) => {
            let visited = data.visitedLinks;
            if (!visited.includes(href)) {
                visited.push(href);
                if (visited.length > 2000) visited.shift();
                chrome.storage.local.set({ visitedLinks: visited }, () => {
                    const customFeed = document.getElementById('my-custom-feed');
                    if (customFeed) cachedFeedHTML = customFeed.innerHTML;
                });
            }
        });
    }
}, true); // Capture Phase fixes YouTube redirection


// --- 6. DATABASE SYNC & RSS FETCHER ---
async function syncVideoDatabase(channels) {
    return new Promise((resolve) => {
        chrome.storage.local.get({ localVideoDB: {} }, async (data) => {
            let db = data.localVideoDB;

            const fetchPromises = channels.map(async (source) => {
                try {
                    const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${source.id}`);
                    const xml = new DOMParser().parseFromString(await response.text(), "text/xml");

                    let fetchedVideos = [];
                    xml.querySelectorAll("entry").forEach(entry => {
                        const media = entry.getElementsByTagNameNS('*', 'group')[0];
                        if (media) {
                            const link = entry.querySelector("link").getAttribute("href");
                            fetchedVideos.push({
                                id: link.split('v=')[1], title: entry.querySelector("title").textContent, link: link,
                                author: entry.querySelector("author name").textContent,
                                thumbnail: media.getElementsByTagNameNS('*', 'thumbnail')[0].getAttribute('url'),
                                date: new Date(entry.querySelector("published").textContent).getTime()
                            });
                        }
                    });

                    // Anti-Shorts redirect check
                    const nonShortsPromises = fetchedVideos.map(async (v) => {
                        try {
                            const res = await fetch(`https://www.youtube.com/shorts/${v.id}`);
                            return (await res.text()).includes('watch?v=') ? v : null;
                        } catch(e) { return v; }
                    });

                    fetchedVideos = (await Promise.all(nonShortsPromises)).filter(v => v !== null);

                    if (!db[source.id]) db[source.id] = [];
                    const existingLinks = new Set(db[source.id].map(v => v.link));
                    fetchedVideos.forEach(v => { if (!existingLinks.has(v.link)) db[source.id].push(v); });
                    db[source.id].sort((a, b) => b.date - a.date);
                    if (db[source.id].length > 1500) db[source.id] = db[source.id].slice(0, 1500);

                } catch (error) { console.error("Sync failed for: ", source.id); }
            });

            await Promise.all(fetchPromises);
            chrome.storage.local.set({ localVideoDB: db }, () => { resolve(db); });
        });
    });
}

// --- 7. MAIN ENGINE ---
async function hijackFeed() {
    if (window.location.pathname !== '/' || !chrome.runtime?.id) return;

    const contentArea = await waitForElement('#primary');
    if (!contentArea) return;

    let customFeed = document.getElementById('my-custom-feed');
    if (!customFeed) {
        customFeed = document.createElement('div');
        customFeed.id = 'my-custom-feed';
        customFeed.style.cssText = `display: block; padding: 24px; padding-top: 80px; width: 100%; box-sizing: border-box; background: var(--yt-spec-base-background); min-height: 100vh;`;
        contentArea.prepend(customFeed);
    }
    customFeed.style.display = 'block';

    if (cachedFeedHTML && (Date.now() - lastFetchTime < CACHE_TIME_LIMIT)) {
        customFeed.innerHTML = cachedFeedHTML;
        document.getElementById('custom-refresh-btn').onclick = forceRefresh;
        return;
    }

    if (isFetching) return;
    isFetching = true;
    customFeed.innerHTML = '<h3 style="color:var(--yt-spec-text-secondary); padding:20px;">Refreshing Feed...</h3>';

    chrome.storage.sync.get({ sources: [], vidLimit: 15, pinnedVideos: [] }, async (data) => {
        chrome.storage.local.get({ visitedLinks: [], hiddenLinks: [] }, async (localData) => {
            if (data.sources.length === 0 && data.pinnedVideos.filter(p => p).length === 0) {
                customFeed.innerHTML = '<h2 class="custom-section-header">Your feed is empty. Add links in the extension popup.</h2>';
                isFetching = false; return;
            }

            let feedHTML = `<div style="display: flex; justify-content: space-between; align-items: center; margin: 10px 0 24px 0;">
                    <h2 class="custom-section-header" style="width: auto;">Your Feed</h2>
                    <button id="custom-refresh-btn" class="icon-btn">↻ Refresh</button>
                </div>`;

            const gridStyle = 'display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 20px; margin-bottom: 40px;';

            // Pins Section
            const validPins = data.pinnedVideos.filter(p => p);
            if (validPins.length > 0) {
                feedHTML += `<h2 class="custom-section-header" style="margin-bottom: 24px; color: #3ea6ff;">★ Pinned Videos</h2><div style="${gridStyle}">`;
                validPins.forEach(v => {
                    feedHTML += `<div class="custom-video-wrapper"><a href="${v.link}" class="custom-video-link" style="display: flex; flex-direction: column; gap: 12px; text-decoration: none;">
                        <img src="${v.thumbnail}" style="width:100%; border-radius:12px; border:2px solid #3ea6ff; aspect-ratio:16/9; object-fit:cover; background:#222;">
                        <span style="color:white; font-size:16px; font-weight:500;">${v.title}</span></a></div>`;
                });
                feedHTML += `</div>`;
            }

            // Playlists Section
            const playlists = data.sources.filter(s => s.type === 'playlist');
            if (playlists.length > 0) {
                feedHTML += `<h2 class="custom-section-header">Your Playlists</h2><div style="${gridStyle}">`;
                playlists.forEach(pl => {
                    feedHTML += `<a href="/playlist?list=${pl.id}" style="display: flex; flex-direction: column; gap: 12px; text-decoration: none;">
                        <img src="${pl.thumbnail || 'https://i.ytimg.com/vi/default/hqdefault.jpg'}" style="width:100%; border-radius:12px; aspect-ratio:16/9; object-fit:cover; background:#222;">
                        <span style="color:white; font-size:16px; font-weight:500;">${pl.label}</span></a>`;
                });
                feedHTML += `</div>`;
            }

            // Channels Section
            const channels = data.sources.filter(s => s.type === 'channel');
            if (channels.length > 0) {
                feedHTML += `<h2 class="custom-section-header">Your Channels</h2>`;
                const localVideoDB = await syncVideoDatabase(channels);

                feedHTML += `<div class="channel-scroll-row">`;
                channels.forEach(c => {
                    feedHTML += `<div class="channel-avatar-wrapper">
                        <a href="/channel/${c.id}" style="display:flex; justify-content:center; text-decoration:none;">
                            <div class="avatar-ring" data-channel="${c.id}" style="background:var(--yt-spec-10-percent-layer);">
                                <img src="${c.avatarUrl}" class="avatar-img">
                                <div class="fetch-more-container"><button class="fetch-btn" data-id="${c.id}">Fetch</button></div>
                            </div>
                        </a>
                        <span class="channel-name-txt">${c.label.substring(0,12)}</span>
                    </div>`;
                });
                feedHTML += `</div><div id="channel-video-grid-container"></div>`;
            }

            customFeed.innerHTML = feedHTML;
            refreshChannelsGridOnly();
            document.getElementById('custom-refresh-btn').onclick = forceRefresh;
            lastFetchTime = Date.now();
            isFetching = false;
        });
    });
}

// --- 8. HELPERS & LISTENERS ---
function waitForElement(s) {
    return new Promise(r => {
        if (document.querySelector(s)) return r(document.querySelector(s));
        const obs = new MutationObserver(() => { if (document.querySelector(s)) { obs.disconnect(); r(document.querySelector(s)); } });
        obs.observe(document.documentElement, { childList: true, subtree: true });
    });
}

window.addEventListener('yt-navigate-finish', hijackFeed);
if (document.body) hijackFeed(); else document.addEventListener('DOMContentLoaded', hijackFeed);