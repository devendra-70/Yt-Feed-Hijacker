document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('linkInput');
    const addBtn = document.getElementById('addBtn');
    const list = document.getElementById('linkList');
    const status = document.getElementById('status');

    // Load saved sources
    chrome.storage.sync.get({ sources: [] }, (data) => {
        data.sources.forEach(src => addListItem(src));
    });

    addBtn.addEventListener('click', async () => {
        let url = input.value.trim();
        if (!url) return;

        status.textContent = "Analyzing link...";
        let type = null;
        let extractedId = null;

        // 1. URL Parsing Logic
        if (url.includes('list=')) {
            type = 'playlist';
            extractedId = new URL(url).searchParams.get('list');
        } else if (url.includes('@')) {
            type = 'channel';
            const handle = url.substring(url.indexOf('@')).split('/')[0].split('?')[0];
            try {
                // Fetch channel page to get the UC... ID
                const res = await fetch(`https://www.youtube.com/${handle}`);
                const text = await res.text();
                const match = text.match(/"externalId":"(UC[^"]+)"/);
                if (match && match[1]) extractedId = match[1];
            } catch (e) {
                status.textContent = "Could not resolve channel handle.";
                return;
            }
        } else if (url.includes('/channel/')) {
            type = 'channel';
            extractedId = url.split('/channel/')[1].split('/')[0].split('?')[0];
        }

        if (!extractedId) {
            status.textContent = "Invalid URL. Please paste a channel or playlist link.";
            return;
        }

        status.textContent = "Fetching details...";

        // 2. Fetch Metadata from RSS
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

            // Grab the thumbnail of the first video to use as the playlist cover
            let thumbnail = "";
            const firstEntry = xml.querySelector("entry");
            if(firstEntry) {
                const media = firstEntry.getElementsByTagNameNS('*', 'thumbnail')[0];
                if(media) thumbnail = media.getAttribute('url');
            }

            // Format the label based on your request
            const label = type === 'playlist' ? `${authorName} : ${feedTitle}` : feedTitle;

            const sourceObj = { type, id: extractedId, label, thumbnail };

            // 3. Save to Chrome Storage
            chrome.storage.sync.get({ sources: [] }, (data) => {
                const sources = data.sources;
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
            });

        } catch (e) {
            status.textContent = "Error fetching YouTube data.";
            console.error(e);
        }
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
});``