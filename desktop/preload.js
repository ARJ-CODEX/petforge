/* PetForge preload: one narrow function, no raw IPC. Copyright (c) A.R.J. */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("petforgeDesktop", Object.freeze({
  notify: (title, body) => ipcRenderer.invoke("petforge:notify", {
    title: String(title ?? "").slice(0, 80),
    body: String(body ?? "").slice(0, 240)
  })
}));
