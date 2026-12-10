const lobbyUrl = "https://qynebula.github.io/mini-game-arcade/";

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") {
      return new Response(null, {
        status: 302,
        headers: { Location: "/games/chess/index.html" + url.search },
      });
    }
    if (url.pathname === "/index.html") return Response.redirect(lobbyUrl, 302);

    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) {
      return Response.json({ message: "这个站点无法连接房间。" }, { status: 403 });
    }
    const roomRequest = new Request(request);
    // Requests from this origin can use the internal room binding without public CORS.
    roomRequest.headers.delete("Origin");
    return env.ROOM_SERVICE.fetch(roomRequest);
  },
};
