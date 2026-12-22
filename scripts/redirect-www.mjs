export default {
  fetch(request) {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.host = "test4test.io";
    url.port = "";
    return Response.redirect(url.href, 308);
  },
};
