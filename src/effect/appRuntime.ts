import * as BrowserHttpClient from "@effect/platform-browser/BrowserHttpClient"
import * as BrowserKeyValueStore from "@effect/platform-browser/BrowserKeyValueStore"
import * as Clipboard from "@effect/platform-browser/Clipboard"
import * as Layer from "effect/Layer"
import * as ManagedRuntime from "effect/ManagedRuntime"
import { BrowserNavigationLive } from "./browserServices"

export const AppLayer = Layer.mergeAll(
  BrowserNavigationLive,
  Clipboard.layer,
  BrowserKeyValueStore.layerLocalStorage,
  BrowserHttpClient.layerXMLHttpRequest
)

export const appRuntime = ManagedRuntime.make(AppLayer)
