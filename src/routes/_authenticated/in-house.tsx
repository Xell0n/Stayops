import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useMembership } from "@/hooks/use-membership";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/in-house")({
  component: InHousePage,
});

type GuestType = "No" | "Yes" | "VIP";
type GuestStage = "arrival" | "stayover" | "departure" | "checked_out";
type GuestStatus = "active" | "checked_out";

interface Room {
  id: string;
  name: string;
}

interface InHouseRow {
  id: string;
  room_id: string | null;
  guest_name: string;
  new_guest: GuestType;
  guest_stage: GuestStage;
  arrival_date: string | null;
  departure_date: string | null;
  stay_duration: string | null;
  activities_planned: string | null;
  dietary_information: string | null;
  housekeeping_requests: string | null;
  general_guest_info: string | null;
  status: GuestStatus;
  created_at: string;
  rooms?: { name: string } | null;
}

function InHousePage() {
  const { user } = useAuth();
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const [roomId, setRoomId] = useState("");
  const [guestName, setGuestName] = useState("");
  const [newGuest, setNewGuest] = useState<GuestType>("No");
  const [guestStage, setGuestStage] = useState<GuestStage>("arrival");
  const [arrivalDate, setArrivalDate] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [stayDuration, setStayDuration] = useState("");
  const [activitiesPlanned, setActivitiesPlanned] = useState("");
  const [dietaryInformation, setDietaryInformation] = useState("");
  const [housekeepingRequests, setHousekeepingRequests] = useState("");
  const [generalGuestInfo, setGeneralGuestInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | GuestStatus>("active");
  const [stageFilter, setStageFilter] = useState<"all" | GuestStage>("all");
  const [guestFilter, setGuestFilter] = useState<"all" | GuestType>("all");

  const [editingRow, setEditingRow] = useState<InHouseRow | null>(null);

  const { data: rooms = [] } = useQuery<Room[]>({
    queryKey: ["rooms", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rooms")
        .select("id, name")
        .eq("company_id", companyId!)
        .eq("status", "active")
        .order("name");

      if (error) throw error;
      return data;
    },
  });

  const { data: rows = [], isLoading } = useQuery<InHouseRow[]>({
    queryKey: ["in-house", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("in_house_daily")
        .select(`
          id,
          room_id,
          guest_name,
          new_guest,
          guest_stage,
          arrival_date,
          departure_date,
          stay_duration,
          activities_planned,
          dietary_information,
          housekeeping_requests,
          general_guest_info,
          status,
          created_at,
          rooms (
            name
          )
        `)
        .eq("company_id", companyId!)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data;
    },
  });

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();

    return rows.filter((row) => {
      const matchesSearch =
        !q ||
        row.guest_name.toLowerCase().includes(q) ||
        row.rooms?.name?.toLowerCase().includes(q) ||
        row.activities_planned?.toLowerCase().includes(q) ||
        row.dietary_information?.toLowerCase().includes(q) ||
        row.housekeeping_requests?.toLowerCase().includes(q) ||
        row.general_guest_info?.toLowerCase().includes(q);

      const matchesStatus = statusFilter === "all" || row.status === statusFilter;
      const matchesStage = stageFilter === "all" || row.guest_stage === stageFilter;
      const matchesGuest = guestFilter === "all" || row.new_guest === guestFilter;

      return matchesSearch && matchesStatus && matchesStage && matchesGuest;
    });
  }, [rows, search, statusFilter, stageFilter, guestFilter]);

  const activeRows = rows.filter((row) => row.status === "active");

  if (membershipLoading) return <div className="text-muted-foreground">Loading…</div>;
  if (!membership?.company) return <Navigate to="/onboarding" />;

  const resetForm = () => {
    setRoomId("");
    setGuestName("");
    setNewGuest("No");
    setGuestStage("arrival");
    setArrivalDate("");
    setDepartureDate("");
    setStayDuration("");
    setActivitiesPlanned("");
    setDietaryInformation("");
    setHousekeepingRequests("");
    setGeneralGuestInfo("");
  };

  const createRow = async (e: FormEvent) => {
    e.preventDefault();

    if (!user || !companyId) {
      toast.error("Missing user or company");
      return;
    }

    if (!guestName.trim()) {
      toast.error("Guest name is required");
      return;
    }

    setBusy(true);

    try {
      const { error } = await supabase.from("in_house_daily").insert({
        company_id: companyId,
        room_id: roomId || null,
        guest_name: guestName.trim(),
        new_guest: newGuest,
        guest_stage: guestStage,
        arrival_date: arrivalDate || null,
        departure_date: departureDate || null,
        stay_duration: stayDuration.trim() || null,
        activities_planned: activitiesPlanned.trim() || null,
        dietary_information: dietaryInformation.trim() || null,
        housekeeping_requests: housekeepingRequests.trim() || null,
        general_guest_info: generalGuestInfo.trim() || null,
        status: guestStage === "checked_out" ? "checked_out" : "active",
        created_by: user.id,
      });

      if (error) throw error;

      resetForm();
      await qc.invalidateQueries({ queryKey: ["in-house", companyId] });
      toast.success("In-house guest added");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (rowId: string, status: GuestStatus) => {
    const { error } = await supabase
      .from("in_house_daily")
      .update({
        status,
        guest_stage: status === "checked_out" ? "checked_out" : "stayover",
      })
      .eq("id", rowId);

    if (error) {
      toast.error(error.message);
      return;
    }

    await qc.invalidateQueries({ queryKey: ["in-house", companyId] });
    toast.success("Status updated");
  };

  const saveEdit = async () => {
    if (!editingRow) return;

    if (!editingRow.guest_name.trim()) {
      toast.error("Guest name is required");
      return;
    }

    const { error } = await supabase
      .from("in_house_daily")
      .update({
        room_id: editingRow.room_id || null,
        guest_name: editingRow.guest_name.trim(),
        new_guest: editingRow.new_guest,
        guest_stage: editingRow.guest_stage,
        arrival_date: editingRow.arrival_date || null,
        departure_date: editingRow.departure_date || null,
        stay_duration: editingRow.stay_duration?.trim() || null,
        activities_planned: editingRow.activities_planned?.trim() || null,
        dietary_information: editingRow.dietary_information?.trim() || null,
        housekeeping_requests: editingRow.housekeeping_requests?.trim() || null,
        general_guest_info: editingRow.general_guest_info?.trim() || null,
        status: editingRow.guest_stage === "checked_out" ? "checked_out" : "active",
      })
      .eq("id", editingRow.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    setEditingRow(null);
    await qc.invalidateQueries({ queryKey: ["in-house", companyId] });
    toast.success("Guest stay updated");
  };

  const removeRow = async (rowId: string) => {
    const confirmed = window.confirm("Delete this in-house daily row?");
    if (!confirmed) return;

    const { error } = await supabase.from("in_house_daily").delete().eq("id", rowId);

    if (error) {
      toast.error(error.message);
      return;
    }

    await qc.invalidateQueries({ queryKey: ["in-house", companyId] });
    toast.success("Row deleted");
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">In-House Daily</h1>
            <p className="text-sm text-muted-foreground">
              Track arrivals, stayovers, departures, guest notes, dietary
              details and housekeeping requests.
            </p>
          </div>

          <Button variant="outline" onClick={() => window.print()}>
            Print In-House Daily
          </Button>
        </div>
      </div>

      <div className="hidden print:block">
        <h1 className="mb-1 text-2xl font-bold">In-House Daily</h1>
        <p className="mb-4 text-sm">
          {membership.company.name} · Generated {new Date().toLocaleString()}
        </p>

        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              <th className="border p-1 text-left">Room</th>
              <th className="border p-1 text-left">Guest</th>
              <th className="border p-1 text-left">Stage</th>
              <th className="border p-1 text-left">New</th>
              <th className="border p-1 text-left">Arrival</th>
              <th className="border p-1 text-left">Departure</th>
              <th className="border p-1 text-left">Duration</th>
              <th className="border p-1 text-left">Activities</th>
              <th className="border p-1 text-left">Dietary</th>
              <th className="border p-1 text-left">HK Requests</th>
              <th className="border p-1 text-left">General Info</th>
            </tr>
          </thead>

          <tbody>
            {activeRows.map((row) => (
              <tr key={row.id}>
                <td className="border p-1 align-top">{row.rooms?.name ?? "—"}</td>
                <td className="border p-1 align-top">{row.guest_name}</td>
                <td className="border p-1 align-top">{formatStage(row.guest_stage)}</td>
                <td className="border p-1 align-top">{row.new_guest}</td>
                <td className="border p-1 align-top">{row.arrival_date ?? "—"}</td>
                <td className="border p-1 align-top">{row.departure_date ?? "—"}</td>
                <td className="border p-1 align-top">{row.stay_duration ?? "—"}</td>
                <td className="border p-1 align-top">{row.activities_planned ?? "—"}</td>
                <td className="border p-1 align-top">{row.dietary_information ?? "—"}</td>
                <td className="border p-1 align-top">{row.housekeeping_requests ?? "—"}</td>
                <td className="border p-1 align-top">{row.general_guest_info ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Card className="print:hidden">
        <CardHeader>
          <CardTitle>Add in-house guest</CardTitle>
          <CardDescription>
            Add one row per occupied room or active guest stay.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={createRow} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-2">
                <Label>Room</Label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                >
                  <option value="">No room selected</option>
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label>Guest name</Label>
                <Input
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Guest name"
                />
              </div>

              <div className="space-y-2">
                <Label>Guest type</Label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={newGuest}
                  onChange={(e) => setNewGuest(e.target.value as GuestType)}
                >
                  <option value="No">Returning</option>
                  <option value="Yes">New guest</option>
                  <option value="VIP">VIP</option>
                </select>
              </div>

              <div className="space-y-2">
                <Label>Stage</Label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={guestStage}
                  onChange={(e) => setGuestStage(e.target.value as GuestStage)}
                >
                  <option value="arrival">Arrival</option>
                  <option value="stayover">Stayover</option>
                  <option value="departure">Departure</option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label>Arrival date</Label>
                <Input
                  type="date"
                  value={arrivalDate}
                  onChange={(e) => setArrivalDate(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label>Departure date</Label>
                <Input
                  type="date"
                  value={departureDate}
                  onChange={(e) => setDepartureDate(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label>Duration of stay</Label>
                <Input
                  value={stayDuration}
                  onChange={(e) => setStayDuration(e.target.value)}
                  placeholder="2 nights"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FieldArea
                label="Activities planned"
                value={activitiesPlanned}
                onChange={setActivitiesPlanned}
                placeholder="Spa, dinner, experience, activity..."
              />
              <FieldArea
                label="Dietary information"
                value={dietaryInformation}
                onChange={setDietaryInformation}
                placeholder="Allergies, dietary needs, preferences..."
              />
              <FieldArea
                label="Housekeeping requests"
                value={housekeepingRequests}
                onChange={setHousekeepingRequests}
                placeholder="Extra towels, cot, sofa bed, room setup..."
              />
              <FieldArea
                label="General guest information"
                value={generalGuestInfo}
                onChange={setGeneralGuestInfo}
                placeholder="Important guest notes..."
              />
            </div>

            <Button type="submit" disabled={busy}>
              {busy ? "Adding..." : "Add to In-House Daily"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="print:hidden">
        <CardHeader>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle>Guest stays</CardTitle>
              <CardDescription>
                Search, filter, edit and manage arrivals, stayovers and departures.
              </CardDescription>
            </div>

            <div className="grid gap-2 sm:grid-cols-4 lg:w-[850px]">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search room, guest, notes..."
              />

              <select
                className="rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "all" | GuestStatus)}
              >
                <option value="active">Active only</option>
                <option value="checked_out">Checked out</option>
                <option value="all">All statuses</option>
              </select>

              <select
                className="rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value as "all" | GuestStage)}
              >
                <option value="all">All stages</option>
                <option value="arrival">Arrivals</option>
                <option value="stayover">Stayovers</option>
                <option value="departure">Departures</option>
                <option value="checked_out">Checked out</option>
              </select>

              <select
                className="rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={guestFilter}
                onChange={(e) => setGuestFilter(e.target.value as "all" | GuestType)}
              >
                <option value="all">All guests</option>
                <option value="Yes">New guests</option>
                <option value="VIP">VIP guests</option>
                <option value="No">Returning guests</option>
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading in-house daily...</p>
          ) : filteredRows.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No matching in-house rows</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Try changing the filters or add a guest above.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1150px] border-collapse text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-3 pr-4">Room / Guest</th>
                    <th className="px-4 py-3">Stage</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Dates</th>
                    <th className="px-4 py-3">Activities</th>
                    <th className="px-4 py-3">Dietary</th>
                    <th className="px-4 py-3">HK Requests</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="py-3 pl-4 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredRows.map((row) => (
                    <tr key={row.id} className="border-b last:border-0">
                      <td className="py-4 pr-4 align-top">
                        <p className="font-medium">{row.rooms?.name ?? "No room"}</p>
                        <p className="text-muted-foreground">{row.guest_name}</p>
                        {row.general_guest_info && (
                          <p className="mt-1 max-w-[240px] truncate text-xs text-muted-foreground">
                            {row.general_guest_info}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-4 align-top">
                        <StageBadge stage={row.guest_stage} />
                      </td>

                      <td className="px-4 py-4 align-top">
                        <GuestBadge type={row.new_guest} />
                      </td>

                      <td className="px-4 py-4 align-top text-muted-foreground">
                        <p>{row.arrival_date ?? "No arrival"}</p>
                        <p>→ {row.departure_date ?? "No departure"}</p>
                        {row.stay_duration && <p className="mt-1 text-xs">{row.stay_duration}</p>}
                      </td>

                      <td className="max-w-[180px] px-4 py-4 align-top">
                        {row.activities_planned || "—"}
                      </td>

                      <td className="max-w-[180px] px-4 py-4 align-top">
                        {row.dietary_information || "—"}
                      </td>

                      <td className="max-w-[180px] px-4 py-4 align-top">
                        {row.housekeeping_requests || "—"}
                      </td>

                      <td className="px-4 py-4 align-top">
                        <StatusBadge status={row.status} />
                      </td>

                      <td className="py-4 pl-4 align-top">
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setEditingRow(row)}
                          >
                            Edit
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updateStatus(
                                row.id,
                                row.status === "active" ? "checked_out" : "active",
                              )
                            }
                          >
                            {row.status === "active" ? "Check out" : "Restore"}
                          </Button>

                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={() => removeRow(row.id)}
                          >
                            Delete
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

      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 print:hidden">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border bg-background p-6 shadow-xl">
            <div className="mb-4">
              <h2 className="text-xl font-semibold">Edit guest stay</h2>
              <p className="text-sm text-muted-foreground">
                Update room, guest stage, dates and operational notes.
              </p>
            </div>

            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="space-y-2">
                  <Label>Room</Label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={editingRow.room_id ?? ""}
                    onChange={(e) =>
                      setEditingRow({ ...editingRow, room_id: e.target.value || null })
                    }
                  >
                    <option value="">No room selected</option>
                    {rooms.map((room) => (
                      <option key={room.id} value={room.id}>
                        {room.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label>Guest name</Label>
                  <Input
                    value={editingRow.guest_name}
                    onChange={(e) =>
                      setEditingRow({ ...editingRow, guest_name: e.target.value })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label>Guest type</Label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={editingRow.new_guest}
                    onChange={(e) =>
                      setEditingRow({ ...editingRow, new_guest: e.target.value as GuestType })
                    }
                  >
                    <option value="No">Returning</option>
                    <option value="Yes">New guest</option>
                    <option value="VIP">VIP</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <Label>Stage</Label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={editingRow.guest_stage}
                    onChange={(e) =>
                      setEditingRow({ ...editingRow, guest_stage: e.target.value as GuestStage })
                    }
                  >
                    <option value="arrival">Arrival</option>
                    <option value="stayover">Stayover</option>
                    <option value="departure">Departure</option>
                    <option value="checked_out">Checked out</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <EditInput label="Arrival date" type="date" value={editingRow.arrival_date ?? ""} onChange={(v) => setEditingRow({ ...editingRow, arrival_date: v })} />
                <EditInput label="Departure date" type="date" value={editingRow.departure_date ?? ""} onChange={(v) => setEditingRow({ ...editingRow, departure_date: v })} />
                <EditInput label="Duration" value={editingRow.stay_duration ?? ""} onChange={(v) => setEditingRow({ ...editingRow, stay_duration: v })} />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <EditArea label="Activities planned" value={editingRow.activities_planned ?? ""} onChange={(v) => setEditingRow({ ...editingRow, activities_planned: v })} />
                <EditArea label="Dietary information" value={editingRow.dietary_information ?? ""} onChange={(v) => setEditingRow({ ...editingRow, dietary_information: v })} />
                <EditArea label="Housekeeping requests" value={editingRow.housekeeping_requests ?? ""} onChange={(v) => setEditingRow({ ...editingRow, housekeeping_requests: v })} />
                <EditArea label="General guest information" value={editingRow.general_guest_info ?? ""} onChange={(v) => setEditingRow({ ...editingRow, general_guest_info: v })} />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditingRow(null)}>
                  Cancel
                </Button>
                <Button onClick={saveEdit}>Save changes</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FieldArea({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}

function EditInput({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function EditArea({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Textarea value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function formatStage(stage: GuestStage) {
  if (stage === "checked_out") return "Checked out";
  return stage.charAt(0).toUpperCase() + stage.slice(1);
}

function StageBadge({ stage }: { stage: GuestStage }) {
  const className =
    stage === "arrival"
      ? "bg-blue-100 text-blue-800"
      : stage === "stayover"
        ? "bg-amber-100 text-amber-800"
        : stage === "departure"
          ? "bg-rose-100 text-rose-800"
          : "bg-slate-100 text-slate-700";

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>
      {formatStage(stage)}
    </span>
  );
}

function GuestBadge({ type }: { type: GuestType }) {
  const label = type === "VIP" ? "VIP" : type === "Yes" ? "New guest" : "Returning";

  const className =
    type === "VIP"
      ? "bg-purple-100 text-purple-800"
      : type === "Yes"
        ? "bg-blue-100 text-blue-800"
        : "bg-slate-100 text-slate-700";

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>
      {label}
    </span>
  );
}

function StatusBadge({ status }: { status: GuestStatus }) {
  const className =
    status === "active"
      ? "bg-emerald-100 text-emerald-800"
      : "bg-slate-100 text-slate-700";

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>
      {status === "active" ? "Active" : "Checked out"}
    </span>
  );
}