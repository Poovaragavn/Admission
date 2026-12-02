import { redirect } from "next/navigation";
import { Activity } from "lucide-react";
import { requireActiveUser, isHeadOrConsultant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default async function ActivityLogsPage() {
  const ctx = await requireActiveUser();
  if (!isHeadOrConsultant(ctx)) {
    redirect("/dashboard");
  }

  const supabase = await createClient();
  const { data: logs } = await supabase
    .from("activity_logs")
    .select("*, profiles(full_name, user_code)")
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: false })
    .limit(150);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">
          Immutable Activity Logs & Audit Trail
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Database-enforced append-only audit trail of user, admission, payment, document,
          commission, and hierarchy actions.
        </p>
      </div>

      {(logs ?? []).length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-2">
            <Activity className="h-10 w-10 mx-auto text-muted-foreground" />
            <p className="font-heading font-semibold">No activity logs recorded yet</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {(logs ?? []).map((log) => {
              const actor = Array.isArray(log.profiles) ? log.profiles[0] : log.profiles;
              return (
                <Card key={log.id}>
                  <CardContent className="p-4 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="accent">{log.action}</Badge>
                      <span className="text-muted-foreground">{formatDateTime(log.created_at)}</span>
                    </div>
                    <p className="font-medium">
                      {actor ? `${actor.full_name} (${actor.user_code})` : "System"}
                    </p>
                    <p className="font-mono text-muted-foreground">
                      {log.entity_type} {log.ip_address ? `• IP ${log.ip_address}` : ""}
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground break-all line-clamp-2">
                      {JSON.stringify(log.new_value || log.previous_value || {})}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>IP Address</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(logs ?? []).map((log) => {
                  const actor = Array.isArray(log.profiles) ? log.profiles[0] : log.profiles;
                  return (
                    <TableRow key={log.id}>
                      <TableCell className="text-xs whitespace-nowrap">
                        {formatDateTime(log.created_at)}
                      </TableCell>
                      <TableCell className="text-xs">
                        {actor ? `${actor.full_name} (${actor.user_code})` : "System"}
                      </TableCell>
                      <TableCell>
                        <Badge variant="accent">{log.action}</Badge>
                      </TableCell>
                      <TableCell className="text-xs font-mono">{log.entity_type}</TableCell>
                      <TableCell className="text-xs font-mono">{log.ip_address || "—"}</TableCell>
                      <TableCell className="text-xs max-w-xs truncate font-mono text-muted-foreground">
                        {JSON.stringify(log.new_value || log.previous_value || {})}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
