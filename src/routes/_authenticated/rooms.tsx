import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMembership } from "@/hooks/use-membership";
import { logMutationEvent } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/rooms")({
  component: RoomsPage,
});

interface Room {
  id: string;
  name: string;
  status: "active" | "inactive";
  created_at: string;
}

function RoomsPage() {
  const { data: membership } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const [roomName, setRoomName] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("active");
  const [busy, setBusy] = useState(false);

  const { data: rooms = [], isLoading } = useQuery<Room[]>({
    queryKey: ["rooms", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rooms")
        .select("id, name, status, created_at")
        .eq("company_id", companyId!)
        .order("name");

      if (error) throw error;
      return data;
    },
  });

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();

    return rooms.filter((room) => {
      const matchesSearch = !q || room.name.toLowerCase().includes(q);
      const matchesStatus = statusFilter === "all" || room.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [rooms, search, statusFilter]);

  const addRoom = async (e: FormEvent) => {
    e.preventDefault();

    if (!companyId) {
      toast.error("Missing company");
      return;
    }

    if (roomName.trim().length < 1) {
      toast.error("Room name is required");
      return;
    }

    const duplicate = rooms.some(
      (room) => room.name.trim().toLowerCase() === roomName.trim().toLowerCase(),
    );

    if (duplicate) {
      toast.error("A room with this name already exists");
      return;
    }

    setBusy(true);

    try {
      const { data: createdRoom, error } = await supabase
        .from("rooms")
        .insert({
          company_id: companyId,
          name: roomName.trim(),
          status: "active",
        })
        .select("id")
        .single();

      if (error) throw error;

      await logMutationEvent({
        companyId,
        action: "room_created",
        resourceType: "room",
        resourceId: createdRoom.id,
        resourceLabel: roomName.trim(),
        metadata: {
          status: "active",
        },
      });

      setRoomName("");
      await qc.invalidateQueries({ queryKey: ["rooms", companyId] });
      toast.success("Room added");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (room: Room, status: "active" | "inactive") => {
    const { error } = await supabase.from("rooms").update({ status }).eq("id", room.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action: status === "active" ? "room_restored" : "room_archived",
      resourceType: "room",
      resourceId: room.id,
      resourceLabel: room.name,
      metadata: {
        oldStatus: room.status,
        newStatus: status,
      },
    });

    await qc.invalidateQueries({ queryKey: ["rooms", companyId] });
    toast.success(status === "active" ? "Room enabled" : "Room disabled");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Rooms</h1>
          <p className="text-sm text-muted-foreground">
            Manage room names so staff can link completed forms and daily notes to the correct room.
          </p>
        </div>

        <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search rooms..."
          />

          <select
            className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}
          >
            <option value="active">Active rooms</option>
            <option value="inactive">Disabled rooms</option>
            <option value="all">All rooms</option>
          </select>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Add room</CardTitle>
          <CardDescription>Example: Room 1, Cottage 2, Spa Suite, Barn Lodge.</CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={addRoom} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="room-name">Room name</Label>
              <Input
                id="room-name"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Room 1"
              />
            </div>

            <Button type="submit" disabled={busy}>
              {busy ? "Adding..." : "Add Room"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Room list</CardTitle>
          <CardDescription>
            Enable or disable rooms from appearing in operational forms.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading rooms...</p>
          ) : rooms.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No rooms yet</p>
              <p className="mt-1 text-sm text-muted-foreground">Add your first room above.</p>
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No matching rooms</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Try changing the search or status filter.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] border-collapse text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredRooms.map((room) => (
                    <tr key={room.id} className="border-b last:border-0">
                      <td className="px-4 py-4">
                        <p className="font-medium">{room.name}</p>
                      </td>

                      <td className="px-4 py-4">
                        <StatusBadge status={room.status} />
                      </td>

                      <td className="px-4 py-4 text-muted-foreground">
                        {new Date(room.created_at).toLocaleDateString()}
                      </td>

                      <td className="px-4 py-4">
                        <div className="flex justify-end">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setStatus(room, room.status === "active" ? "inactive" : "active")
                            }
                          >
                            {room.status === "active" ? "Disable" : "Enable"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatusBadge({ status }: { status: "active" | "inactive" }) {
  const className =
    status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700";

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>
      {status === "active" ? "Active" : "Disabled"}
    </span>
  );
}
