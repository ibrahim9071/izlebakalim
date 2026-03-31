// Cloudflare Worker - HLS Proxy (Tek kanal)
// Sadece trox.cinemax6.com yayını için

addEventListener('fetch', event => {
  event.respondWith(handleRequest(event.request));
});

async function handleRequest(request) {
  const url = new URL(request.url);
  const pathname = url.pathname.slice(1);

  // TEK KANAL - trox.cinemax6.com
  const channels = {
    "play": "https://trox.cinemax6.com:3330/stream/play.m3u8"
  };

  // 1. Ana playlist isteği: /play.m3u8
  if (pathname === "play.m3u8") {
    const targetM3u8 = channels["play"];
    
    try {
      const resp = await fetch(targetM3u8, {
        headers: { 
          'User-Agent': 'Mozilla/5.0',
          'Origin': 'https://trox.cinemax6.com',
          'Referer': 'https://trox.cinemax6.com/'
        },
        redirect: 'follow',
      });

      if (!resp.ok) throw new Error(`upstream ${resp.status}`);

      let body = await resp.text();

      // Segment rewrite - hepsini proxy üzerinden geçir
      body = body.replace(
        /^(?!#)(?!\s*\( ).*\.(ts|m4s|fmp4|mp4|key|aac|mp3|vtt)(?:\?.*)?/gmi,
        (match) => {
          let segUrl = match.trim();
          if (!segUrl.startsWith('http')) {
            segUrl = new URL(segUrl, targetM3u8).href;
          }
          const encoded = btoa(segUrl).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          return `/proxy/${encoded}`;
        }
      );

      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache'
        }
      });
    } catch (err) {
      return new Response(`Hata: ${err.message}`, { status: 502 });
    }
  }

  // 2. Segment isteği: /proxy/base64url-encoded
  if (pathname.startsWith('proxy/')) {
    let encoded = pathname.split('/')[1];
    encoded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    while (encoded.length % 4) encoded += '=';
    
    let realUrl;
    try {
      realUrl = atob(encoded);
    } catch {
      return new Response('Geçersiz URL', { status: 400 });
    }

    try {
      const segResp = await fetch(realUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0',
          'Referer': new URL(realUrl).origin + '/'
        }
      });
      
      const headers = new Headers(segResp.headers);
      headers.set('Access-Control-Allow-Origin', '*');
      
      return new Response(segResp.body, { status: segResp.status, headers });
    } catch (err) {
      return new Response(`Proxy hatası: ${err.message}`, { status: 502 });
    }
  }

  return new Response("Kullanım: /play.m3u8", { status: 200 });
}