import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ActiveMute, type MutesResponse } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, LoadingState, QueryError } from "@/components/QueryFeedback";
import { Loader2, Volume2 } from "lucide-react";

export function MutesCard() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["mutes"], queryFn: api.getMutes, refetchInterval: 10000, retry: false,
  });
  const [notice, setNotice] = useState("");
  const cancel = useMutation({
    mutationFn: (mute: ActiveMute) => api.cancelMute({
      chatId: mute.chatId, senderId: mute.senderId, expectedUntil: mute.until,
    }),
    onSuccess: (_response, mute) => {
      queryClient.setQueryData<MutesResponse>(["mutes"], (current) => current && ({
        ...current, mutes: current.mutes.filter((entry) =>
          entry.chatId !== mute.chatId || entry.senderId !== mute.senderId || entry.until !== mute.until),
      }));
      setNotice(`Mute cancelled for ${mute.displayName ?? mute.senderId} in ${mute.chatName ?? mute.chatId}. Chat announcement queued.`);
      void queryClient.invalidateQueries({ queryKey: ["mutes"] });
    },
    onError: () => { void queryClient.invalidateQueries({ queryKey: ["mutes"] }); },
  });

  function confirmCancel(mute: ActiveMute) {
    if (!window.confirm(`Cancel the mute for ${mute.displayName ?? mute.senderId} in ${mute.chatName ?? mute.chatId}? Fake-debt charges and forced sleep will not change. A chat announcement will be queued.`)) return;
    setNotice("");
    cancel.mutate(mute);
  }

  return <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-2"><Volume2 className="h-4 w-4" /> Active mutes</CardTitle>
      <CardDescription>Cancel a bot.mute penalty for a player in one chat. This does not refund fake debt or wake a player who is separately forced asleep.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      <Button type="button" variant="outline" disabled={query.isFetching || cancel.isPending}
        onClick={() => void query.refetch()}>Refresh mutes</Button>
      {query.isPending && <LoadingState>Loading active mutes...</LoadingState>}
      {query.error && <QueryError message={`Active mutes unavailable: ${query.error.message}`}
        onRetry={() => void query.refetch()} retrying={query.isFetching} retryLabel="Retry mutes" />}
      {query.data && !query.error && (query.data.mutes.length === 0
        ? <EmptyState>No active mutes.</EmptyState>
        : <ul className="space-y-3">{query.data.mutes.map((mute) => <li
          key={JSON.stringify([mute.chatId, mute.senderId])} className="rounded-md border p-3 space-y-2 text-sm">
          <p className="break-words font-medium">{mute.displayName ?? mute.senderId}</p>
          {mute.displayName && <p className="break-all text-xs text-muted-foreground">{mute.senderId}</p>}
          <p className="break-all">Chat: {mute.chatName ?? mute.chatId}</p>
          <p>Muted until <time dateTime={new Date(mute.until).toISOString()}>{new Date(mute.until).toLocaleString()}</time></p>
          <Button type="button" variant="outline" disabled={cancel.isPending || query.isFetching}
            aria-label={`Cancel mute for ${mute.displayName ?? mute.senderId} in ${mute.chatName ?? mute.chatId}`}
            onClick={() => confirmCancel(mute)}>
            {cancel.isPending && cancel.variables?.chatId === mute.chatId && cancel.variables?.senderId === mute.senderId
              && <Loader2 className="h-4 w-4 animate-spin" />}
            Cancel mute
          </Button>
        </li>)}</ul>)}
      {cancel.error && <p role="alert" className="text-sm text-destructive">Could not cancel mute: {cancel.error.message}</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
    </CardContent>
  </Card>;
}
