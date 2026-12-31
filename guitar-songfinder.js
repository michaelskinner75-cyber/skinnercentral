(()=>{'use strict';
 const $=id=>document.getElementById(id);if(!$('songFinder'))return;
 const status=s=>$('lookupStatus').textContent=s;
 function clean(s,limit=200){return String(s||'').replace(/https?:\/\/\S+/gi,' ').replace(/\s+/g,' ').trim().slice(0,limit)}
 function update(){
  const title=clean($('lookupSong').value),artist=clean($('lookupArtist').value,100);
  $('lookupResult').hidden=!title;
  if(!title)return;
  const search=[title,artist,'guitar chords'].filter(Boolean).join(' ');
  $('lookupDisplay').textContent=[title,artist].filter(Boolean).join(' — ');
  $('lookupUG').href='https://www.google.com/search?q='+encodeURIComponent('site:ultimate-guitar.com '+search);
  $('lookupChordify').href='https://www.google.com/search?q='+encodeURIComponent('site:chordify.net '+search);
 }
 $('lookupSong').addEventListener('input',update);$('lookupArtist').addEventListener('input',update);
 $('clearSong').addEventListener('click',()=>{$('lookupSong').value='';$('lookupArtist').value='';update();status('Enter a song name, or identify a new song with Shazam.')});
 $('pasteSong').addEventListener('click',async()=>{try{const raw=await navigator.clipboard.readText(),value=clean(raw);if(!value){status('Clipboard only contains a link or is empty. Copy the song title and artist instead.');return}$('lookupSong').value=value;update();status('Song name pasted. Confirm it, then choose a chord site.')}catch{status('Paste the Shazam result into the song field using your phone’s paste menu.')}});
 $('copyCallback').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('shortcutCallback').textContent);status('Callback URL copied. Add the encoded song variable at the end.')}catch{status('Select the callback URL text and copy it manually.')}});
 function stopLocal(){if(!$('stopListen').disabled)$('stopListen').click()}
 $('openShazam').addEventListener('click',stopLocal);
 $('runGuitarShortcut').addEventListener('click',()=>{stopLocal();status('If iPhone says the shortcut is missing, follow the one-time setup steps below.')});
 const p=new URLSearchParams(location.search);
 const incoming=clean(p.get('song')),artist=clean(p.get('artist'),100);
 if(incoming){$('lookupSong').value=incoming;$('lookupArtist').value=artist;update();status('Song received from the shortcut link. Choose a chord-chart provider.')}
 if(p.get('view')==='listen'||incoming){document.querySelector('[data-mode="listen"]')?.click()}
 update();
})();
