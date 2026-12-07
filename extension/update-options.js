document.getElementById("update-version").textContent="v"+chrome.runtime.getManifest().version;
document.getElementById("update-now").addEventListener("click",()=>chrome.tabs.create({url:"https://github.com/Alervery/bindai/releases/latest"}));
