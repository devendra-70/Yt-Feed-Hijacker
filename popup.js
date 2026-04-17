document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('linkInput');
    const addBtn = document.getElementById('addBtn');
    const list = document.getElementById('linkList');
    const status = document.getElementById('status');
    const vidLimitInput = document.getElementById('vidLimit');
    const channelLimitInput = document.getElementById('channelLimit');
    const clearMemBtn = document.getElementById('clearMemBtn');

    // Load saved data and settings
    chrome.storage.sync.get({ sources: [], vidLimit: 15, channelLimit: 20 }, (data) => {
        data.sources.forEach(src => addListItem(src));
        vidLimitInput.value = data.vidLimit;
        channelLimitInput.value = data.channelLimit;
    });

    // Save limits on change (UPDATED MAX TO 50)
    vidLimitInput.addEventListener('change', (e) => {
        let val = parseInt(e.target.value);
        if (val < 1) val = 1;
        if (val > 50) val = 50;
        chrome.storage.sync.set({ vidLimit: val });
    });

    channelLimitInput.addEventListener('change', (e) => {
        let val = parseInt(e.target.value);
        if (val < 1) val = 1;
        chrome.storage.sync.set({ channelLimit: val });
    });

    // Clear Memory logic
    clearMemBtn.addEventListener('click', () => {
        if(confirm("Are you sure? This will un-dim all watched videos and bring back hidden videos. Your channels will NOT be deleted.")) {
            chrome.storage.local.set({ visitedLinks: [], hiddenLinks: [] }, () => {
                clearMemBtn.textContent = "Cleared!";
                setTimeout(() => clearMemBtn.textContent = "Clear Watched Memory", 2000);
            });
        }
    });

    // Add source logic
    addBtn.addEventListener('click', async () => {
        let url = input.value.trim();
        if (!url) return;

        status.textContent = "Analyzing link...";
        let type = null;
        let extractedId = null;

        if (url.includes('list=')) {
            type = 'playlist';
            extractedId = new URL(url).searchParams.get('list');
        } else if (url.includes('@')) {
            type = 'channel';
            const handle = url.substring(url.indexOf('@')).split('/')[0].split('?')[0];
            try {
                const res = await fetch(`https://www.youtube.com/${handle}`);
                const text = await res.text();
                const match = text.match(/"externalId":"(UC[^"]+)"/);
                if (match && match[1]) extractedId = match[1];
            } catch (e) {
                status.textContent = "Could not resolve handle.";
                return;
            }
        } else if (url.includes('/channel/')) {
            type = 'channel';
            extractedId = url.split('/channel/')[1].split('/')[0].split('?')[0];
        }

        if (!extractedId) {
            status.textContent = "Invalid URL.";
            return;
        }

        chrome.storage.sync.get({ sources: [], channelLimit: 20 }, async (data) => {
            const sources = data.sources;
            if (type === 'channel') {
                const currentChannelCount = sources.filter(s => s.type === 'channel').length;
                if (currentChannelCount >= data.channelLimit) {
                    status.textContent = `Limit reached! Max ${data.channelLimit} channels.`;
                    return;
                }
            }

            status.textContent = "Fetching details...";

            try {
                const rssUrl = type === 'playlist'
                    ? `https://www.youtube.com/feeds/videos.xml?playlist_id=${extractedId}`
                    : `https://www.youtube.com/feeds/videos.xml?channel_id=${extractedId}`;

                const res = await fetch(rssUrl);
                if (!res.ok) throw new Error("RSS Failed");

                const text = await res.text();
                const xml = new DOMParser().parseFromString(text, "text/xml");

                const feedTitle = xml.querySelector("feed > title").textContent;
                const authorName = xml.querySelector("feed > author > name") ? xml.querySelector("feed > author > name").textContent : "Unknown";

                let thumbnail = "";
                const firstEntry = xml.querySelector("entry");
                if(firstEntry) {
                    const media = firstEntry.getElementsByTagNameNS('*', 'thumbnail')[0];
                    if(media) thumbnail = media.getAttribute('url');
                }

                let avatarUrl = "https://www.gravatar.com/avatar/00000000?d=mp";
                if (type === 'channel') {
                    try {
                        const htmlRes = await fetch(`https://www.youtube.com/channel/${extractedId}`);
                        const htmlText = await htmlRes.text();
                        const avatarMatch = htmlText.match(/<meta property="og:image" content="([^"]+)"/);
                        if (avatarMatch && avatarMatch[1]) avatarUrl = avatarMatch[1];
                    } catch(e) {}
                }

                const label = type === 'playlist' ? `${authorName} : ${feedTitle}` : feedTitle;
                const sourceObj = { type, id: extractedId, label, thumbnail, avatarUrl };

                if (!sources.find(s => s.id === sourceObj.id)) {
                    sources.push(sourceObj);
                    chrome.storage.sync.set({ sources: sources }, () => {
                        addListItem(sourceObj);
                        input.value = '';
                        status.textContent = "Added successfully!";
                        setTimeout(() => status.textContent = "", 2000);
                    });
                } else {
                    status.textContent = "Already in your feed.";
                }

            } catch (e) {
                status.textContent = "Error fetching YouTube data.";
            }
        });
    });

    function addListItem(source) {
        const li = document.createElement('li');
        li.innerHTML = `<span>${source.label} <br><small style="color:gray; font-weight:normal;">${source.type.toUpperCase()}</small></span>`;

        const removeSpan = document.createElement('span');
        removeSpan.textContent = 'X';
        removeSpan.className = 'remove-btn';
        removeSpan.onclick = () => {
            chrome.storage.sync.get({ sources: [] }, (data) => {
                const updatedSources = data.sources.filter(item => item.id !== source.id);
                chrome.storage.sync.set({ sources: updatedSources }, () => {
                    li.remove();
                });
            });
        };
        li.appendChild(removeSpan);
        list.appendChild(li);
    }
});