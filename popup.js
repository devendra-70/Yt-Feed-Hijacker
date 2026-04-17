document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('linkInput');
    const addBtn = document.getElementById('addBtn');
    const list = document.getElementById('linkList');
    const status = document.getElementById('status');
    const vidLimitInput = document.getElementById('vidLimit');
    const channelLimitInput = document.getElementById('channelLimit');
    const clearMemBtn = document.getElementById('clearMemBtn');

    const pinInputs = [document.getElementById('pin1'), document.getElementById('pin2'), document.getElementById('pin3')];
    const savePinsBtn = document.getElementById('savePinsBtn');

    // Load Data
    chrome.storage.sync.get({ sources: [], vidLimit: 15, channelLimit: 20, pinnedVideos: [] }, (data) => {
        data.sources.forEach(src => addListItem(src));
        vidLimitInput.value = data.vidLimit;
        channelLimitInput.value = data.channelLimit;
        data.pinnedVideos.forEach((vid, i) => { if(vid) pinInputs[i].value = vid.link; });
    });

    // Save Settings
    vidLimitInput.onchange = (e) => chrome.storage.sync.set({ vidLimit: parseInt(e.target.value) });
    channelLimitInput.onchange = (e) => chrome.storage.sync.set({ channelLimit: parseInt(e.target.value) });

    // Save Pins
    savePinsBtn.onclick = async () => {
        savePinsBtn.textContent = "Processing...";
        const pinnedVideos = [];
        for (const inp of pinInputs) {
            const url = inp.value.trim();
            if (!url) { pinnedVideos.push(null); continue; }
            try {
                const res = await fetch(`https://www.youtube.com/oembed?url=${url}&format=json`);
                const d = await res.json();
                pinnedVideos.push({ link: url, title: d.title, author: d.author_name, thumbnail: d.thumbnail_url, id: url.split('v=')[1]?.split('&')[0] || url.split('/').pop() });
            } catch (e) { pinnedVideos.push(null); }
        }
        chrome.storage.sync.set({ pinnedVideos }, () => {
            savePinsBtn.textContent = "Pins Updated!";
            setTimeout(() => savePinsBtn.textContent = "Update Pins", 2000);
        });
    };

    clearMemBtn.onclick = () => {
        if(confirm("Clear watched history and hidden videos?")) {
            chrome.storage.local.set({ visitedLinks: [], hiddenLinks: [] }, () => {
                clearMemBtn.textContent = "Cleared!";
                setTimeout(() => clearMemBtn.textContent = "Clear Memory", 2000);
            });
        }
    };

    addBtn.onclick = async () => {
        let url = input.value.trim();
        if (!url) return;
        status.textContent = "Analyzing...";
        let type = url.includes('list=') ? 'playlist' : 'channel';
        let extractedId = null;

        if (type === 'playlist') extractedId = new URL(url).searchParams.get('list');
        else if (url.includes('@')) {
            const handle = url.substring(url.indexOf('@')).split('/')[0].split('?')[0];
            const res = await fetch(`https://www.youtube.com/${handle}`);
            const text = await res.text();
            extractedId = text.match(/"externalId":"(UC[^"]+)"/)?.[1];
        }

        if (!extractedId) { status.textContent = "Invalid URL."; return; }

        chrome.storage.sync.get({ sources: [], channelLimit: 20 }, async (data) => {
            if (type === 'channel' && data.sources.filter(s => s.type === 'channel').length >= data.channelLimit) {
                status.textContent = "Channel limit reached."; return;
            }

            try {
                const rssUrl = `https://www.youtube.com/feeds/videos.xml?${type === 'playlist' ? 'playlist_id' : 'channel_id'}=${extractedId}`;
                const res = await fetch(rssUrl);
                const xml = new DOMParser().parseFromString(await res.text(), "text/xml");
                const title = xml.querySelector("feed > title").textContent;
                const author = xml.querySelector("feed > author > name")?.textContent || "YouTube";

                let avatarUrl = "https://www.gravatar.com/avatar/000?d=mp";
                if (type === 'channel') {
                    const hRes = await fetch(`https://www.youtube.com/channel/${extractedId}`);
                    avatarUrl = (await hRes.text()).match(/<meta property="og:image" content="([^"]+)"/)?.[1] || avatarUrl;
                }

                const sourceObj = { type, id: extractedId, label: type === 'playlist' ? `${author} : ${title}` : title, avatarUrl, thumbnail: "" };
                const sources = data.sources;
                if (!sources.find(s => s.id === extractedId)) {
                    sources.push(sourceObj);
                    chrome.storage.sync.set({ sources }, () => { addListItem(sourceObj); input.value = ''; status.textContent = "Added!"; });
                }
            } catch (e) { status.textContent = "Error fetching data."; }
        });
    };

    function addListItem(source) {
        const li = document.createElement('li');
        li.innerHTML = `${source.label.substring(0, 30)}... <span class="remove-btn">X</span>`;
        li.querySelector('.remove-btn').onclick = () => {
            chrome.storage.sync.get({ sources: [] }, (d) => {
                const filtered = d.sources.filter(s => s.id !== source.id);
                chrome.storage.sync.set({ sources: filtered }, () => li.remove());
            });
        };
        list.appendChild(li);
    }
});