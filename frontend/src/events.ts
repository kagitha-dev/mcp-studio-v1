import { useEffect, useRef, useState } from 'react'
import { getToken } from './api'
import type { StudioEvent } from './types'

type Listener = (e: StudioEvent) => void

/** One shared WebSocket to /ws/events with automatic reconnect. */
class EventStream {
  private ws: WebSocket | null = null
  private listeners = new Set<Listener>()
  private statusListeners = new Set<(up: boolean) => void>()
  private retry = 0
  up = false

  connect() {
    if (this.ws) return
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const token = getToken()
    const url = `${proto}://${location.host}/ws/events${token ? `?token=${encodeURIComponent(token)}` : ''}`
    const ws = new WebSocket(url)
    this.ws = ws
    ws.onopen = () => {
      this.retry = 0
      this.setUp(true)
    }
    ws.onmessage = (m) => {
      try {
        const e = JSON.parse(m.data) as StudioEvent
        this.listeners.forEach((l) => l(e))
      } catch {
        /* ignore */
      }
    }
    ws.onclose = () => {
      this.ws = null
      this.setUp(false)
      const delay = Math.min(10000, 500 * 2 ** this.retry++)
      setTimeout(() => this.connect(), delay)
    }
  }

  private setUp(v: boolean) {
    this.up = v
    this.statusListeners.forEach((l) => l(v))
  }

  subscribe(l: Listener) {
    this.connect()
    this.listeners.add(l)
    return () => {
      this.listeners.delete(l)
    }
  }

  onStatus(l: (up: boolean) => void) {
    this.statusListeners.add(l)
    return () => {
      this.statusListeners.delete(l)
    }
  }
}

export const events = new EventStream()

/** Calls the handler for every event on a channel. */
export function useChannel(channel: string | null, handler: Listener) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!channel) return
    return events.subscribe((e) => {
      if (e.channel === channel) ref.current(e)
    })
  }, [channel])
}

export function useSocketUp() {
  const [up, setUp] = useState(events.up)
  useEffect(() => {
    events.connect()
    return events.onStatus(setUp)
  }, [])
  return up
}
