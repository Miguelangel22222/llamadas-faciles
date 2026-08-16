const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.get("/", (req, res) => res.redirect("/llamadasfacil.html"));
app.use(express.static(path.join(__dirname, "..", "public")));

const pares = new Map();

function agregar(socket, sala) {
  if (!sala) return;
  if (!pares.has(sala)) pares.set(sala, new Set());
  pares.get(sala).add(socket.id);
  if (!socket.salas) socket.salas = new Set();
  socket.salas.add(sala);
}

function otros(sala, exceptSocketId) {
  const set = pares.get(sala);
  if (!set) return [];
  return [...set].filter((id) => id !== exceptSocketId);
}

/* ===== Chat persistente ===== */
const CHAT_FILE = path.join(__dirname, "chat.json");
const historial = new Map();
try {
  const data = JSON.parse(fs.readFileSync(CHAT_FILE, "utf8"));
  for (const k in data) historial.set(k, data[k]);
} catch (e) {}
function guardarChat() {
  fs.writeFileSync(CHAT_FILE, JSON.stringify(Object.fromEntries(historial)));
}

io.on("connection", (socket) => {
  socket.on("registrar", (salas) => {
    (Array.isArray(salas) ? salas : [salas]).forEach((s) => agregar(socket, s));
  });

  socket.on("unirChat", ({ sala }) => {
    socket.emit("historial", { sala, mensajes: historial.get(sala) || [] });
  });

  socket.on("chat", ({ sala, desde, texto, ts }) => {
    const arr = historial.get(sala) || [];
    arr.push({ desde, texto, ts });
    historial.set(sala, arr);
    guardarChat();
    otros(sala, socket.id).forEach((id) =>
      io.to(id).emit("chat", { sala, desde, texto, ts })
    );
  });

  socket.on("llamar", ({ para, desde, nombre }) => {
    otros(para, socket.id).forEach((id) =>
      io.to(id).emit("entrante", { para, desde, nombre })
    );
  });

  socket.on("senal", ({ para, data }) => {
    otros(para, socket.id).forEach((id) => io.to(id).emit("senal", data));
  });

  socket.on("colgar", ({ para }) => {
    otros(para, socket.id).forEach((id) => io.to(id).emit("colgado"));
  });

  socket.on("rechazar", ({ para }) => {
    otros(para, socket.id).forEach((id) => io.to(id).emit("rechazado"));
  });

  socket.on("disconnect", () => {
    if (socket.salas) {
      socket.salas.forEach((s) => {
        const set = pares.get(s);
        if (set) {
          set.delete(socket.id);
          if (set.size === 0) pares.delete(s);
        }
      });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log("Servidor en http://localhost:" + PORT));
