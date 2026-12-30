// 幻宇星球 Loon 脚本
// 插件配置: requires-body=true, binary-body-mode=true
// $request.body / 响应 data 均为 Uint8Array，无 UTF-8 解码问题
var WORKER = "https://huanyu-proxy.daoyufan.workers.dev";

var url = $request.url;
var method = ($request.method || "GET").toLowerCase();
var match = url.match(/^https?:\/\/([^/?#]+)(\/[^?#]*)?(\?.*)?/);

if (match) {
  var originalHost = match[1];
  var targetUrl = WORKER + (match[2] || "/") + (match[3] || "");
  var headers = {};
  var orig = $request.headers || {};
  for (var k in orig) {
    var lk = k.toLowerCase();
    if (lk !== "host" && lk !== "content-length" && lk !== "accept-encoding") {
      headers[k] = orig[k];
    }
  }

  // 将客户端原始访问域名告知 Worker，供其动态识别目标站点
  headers["X-Original-Host"] = originalHost;
  headers["X-Forwarded-Host"] = originalHost;
  // 请求未压缩的响应，确保 HTML 字节替换可以工作
  headers["Accept-Encoding"] = "identity";

  var options = {
    url: targetUrl,
    headers: headers,
    timeout: 15000,
    "binary-mode": true,
  };

  // binary-body-mode=true → $request.body 是 Uint8Array
  if ($request.body) options.body = $request.body;

  var fn = $httpClient[method] || $httpClient.get;
  fn(options, function (error, response, data) {
    if (error) {
      $done({ response: { status: 502, body: String(error) } });
      return;
    }
    var resp = response || {};
    var code = resp.status || 200;
    var h = resp.headers || {};
    var out = {};
    for (var k in h) {
      if (!/^(content-encoding|content-length|transfer-encoding)$/i.test(k)) out[k] = h[k];
    }
    // 仅对 HTML 响应做域名映射；不改图片、CSS、JS 等二进制/静态资源
    var contentType = "";
    for (var hk in h) {
      if (hk.toLowerCase() === "content-type") contentType = String(h[hk] || "").toLowerCase();
    }

    // 同步修正响应头中公布的站点地址（如 WordPress Link / Location）
    if (originalHost && originalHost.toLowerCase() !== "hyxq05.com") {
      for (var oh in out) {
        if (/^(link|location)$/i.test(oh) && typeof out[oh] === "string") {
          out[oh] = out[oh].replace(/https?:\/\/hyxq05\.com/ig, function (v) {
            return v.replace(/hyxq05\.com/ig, originalHost);
          }).replace(/(^|[<@;= ])hyxq05\.com/ig, function (v, p) {
            return p + originalHost;
          });
        }
      }
    }

    // data 为 Uint8Array。按字节替换 HTML 中的绝对域名，避免 UTF-8 解码/重编码破坏页面。
    if (contentType.indexOf("text/html") !== -1 && data && typeof data.length === "number" &&
        originalHost && originalHost.toLowerCase() !== "hyxq05.com") {
      var from = [104,121,120,113,48,53,46,99,111,109]; // hyxq05.com
      var to = [];
      for (var ti = 0; ti < originalHost.length; ti++) to.push(originalHost.charCodeAt(ti));
      var bytes = data;
      var chunks = [];
      var i = 0;
      while (i < bytes.length) {
        var found = true;
        if (i + from.length <= bytes.length) {
          for (var j = 0; j < from.length; j++) {
            if (bytes[i + j] !== from[j]) { found = false; break; }
          }
        } else {
          found = false;
        }
        if (found) {
          for (var k2 = 0; k2 < to.length; k2++) chunks.push(to[k2]);
          i += from.length;
        } else {
          chunks.push(bytes[i]);
          i++;
        }
      }
      var rewritten = new Uint8Array(chunks.length);
      for (var bi = 0; bi < chunks.length; bi++) rewritten[bi] = chunks[bi];
      data = rewritten;
    }

    $done({ response: { status: code, headers: out, body: data } });
  });
} else {
  $done({});
}
