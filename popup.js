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
        let inputValue = input.value.trim();
        if (!inputValue) return;

        status.textContent = "Processing...";
        let sourceObj = null;

        // Is it a playlist?
        if (inputValue.startsWith('PL') || inputValue.includes('list=')) {
            let playlistId = inputValue.includes('list=') ? new URLSearchParams(inputValue.split('?')[1]).get('list') : inputValue;
            sourceObj = { type: 'playlist', id: playlistId, label: `Playlist: ${playlistId}` };
        }
        // Is it a channel handle?
        else if (inputValue.startsWith('@')) {
            try {
                // Fetch the channel page to find the hidden Channel ID
                const res = await fetch(`https://www.youtube.com/${inputValue}`);
                const text = await res.text();
                const match = text.match(/"externalId":"(UC[^"]+)"/);
                if (match && match[1]) {
                    sourceObj = { type: 'channel', id: match[1], label: inputValue };
                } else {
                    status.textContent = "Could not find channel ID.";
                    return;
                }
            } catch (e) {
                status.textContent = "Error finding channel.";
                return;
            }
        } else {
            status.textContent = "Enter an @handle or Playlist ID.";
            return;
        }

        if (sourceObj) {
            chrome.storage.sync.get({ sources: [] }, (data) => {
                const sources = data.sources;
                // Avoid duplicates
                if (!sources.find(s => s.id === sourceObj.id)) {
                    sources.push(sourceObj);
                    chrome.storage.sync.set({ sources: sources }, () => {
                        addListItem(sourceObj);
                        input.value = '';
                        status.textContent = "Added!";
                        setTimeout(() => status.textContent = "", 2000);
                    });
                } else {
                    status.textContent = "Already added.";
                }
            });
        }
    });

    function addListItem(source) {
        const li = document.createElement('li');
        li.textContent = source.label;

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