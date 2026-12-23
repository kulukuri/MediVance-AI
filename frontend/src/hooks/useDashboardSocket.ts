import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { queryClient } from "../lib/queryClient";

export type SocketStatus = "connected" | "reconnecting" | "offline";

export function useDashboardSocket(onEvent?: (event: Record<string, unknown>) => void): SocketStatus {
  const { session } = useAuth();
  const [status, setStatus] = useState<SocketStatus>("offline");

  useEffect(() => {
    if (!session?.access_token) {
      setStatus("offline");
      return;
    }

    let cancelled = false;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws/dashboard?token=${encodeURIComponent(
        session.access_token
      )}`;

      try {
        socket = new WebSocket(wsUrl);
        socket.onopen = () => {
          attempt = 0;
          if (!cancelled) setStatus("connected");
        };
        socket.onmessage = (msg) => {
          try {
            const parsed = JSON.parse(msg.data) as Record<string, unknown>;
            queryClient.invalidateQueries({ queryKey: ["patient"] });
            queryClient.invalidateQueries({ queryKey: ["doctor"] });
            queryClient.invalidateQueries({ queryKey: ["notifications"] });
            onEvent?.(parsed);
          } catch {
            // ignore malformed websocket payload
          }
        };
        socket.onclose = () => {
          if (cancelled) return;
          setStatus("reconnecting");
          attempt = Math.min(attempt + 1, 5);
          const delay = Math.min(15000, 1500 * Math.pow(2, attempt - 1));
          retryTimer = setTimeout(connect, delay);
        };
        socket.onerror = () => {
          socket?.close();
        };
      } catch {
        setStatus("offline");
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [session?.access_token, onEvent]);

  return status;
}
