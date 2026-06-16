import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { logMutationEvent, logPrintEvent, logViewEvent } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  adults: number;
  children: number;
  pets: number;
  status: GuestStatus;
  created_at: string;
  rooms?: { name: string } | null;
}

interface MealSeatSummary {
  id: string;
  breakfast_seats: number | null;
  lunch_seats: number | null;
  dinner_seats: number | null;
}

interface StageSummary {
  rows: InHouseRow[];
  rooms: number;
  adults: number;
  children: number;
  pets: number;
  guests: number;
}

function InHousePage() {
  const { user } = useAuth();
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();
  const reportDate = getLocalDate();
  const canManageMealSeats =
    Boolean(membership?.isPlatformAdmin) ||
    Boolean(membership?.isCompanyAdmin) ||
    hasRole(membership?.roles ?? [], "platform_admin", "company_admin", "manager");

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
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [pets, setPets] = useState(0);
  const [busy, setBusy] = useState(false);
  const [mealSeatsBusy, setMealSeatsBusy] = useState(false);
  const [breakfastSeats, setBreakfastSeats] = useState("");
  const [lunchSeats, setLunchSeats] = useState("");
  const [dinnerSeats, setDinnerSeats] = useState("");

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
        .select(
          `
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
          adults,
          children,
          pets,
          status,
          created_at,
          rooms (
            name
          )
        `,
        )
        .eq("company_id", companyId!)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data;
    },
  });

  const { data: mealSeatSummary = null } = useQuery<MealSeatSummary | null>({
    queryKey: ["in-house-meal-seats", companyId, reportDate],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("in_house_daily_summary")
        .select("id, breakfast_seats, lunch_seats, dinner_seats")
        .eq("company_id", companyId!)
        .eq("report_date", reportDate)
        .maybeSingle();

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
  const groupedRows = useMemo(
    () =>
      [
        ["arrival", "Arrivals"],
        ["stayover", "Stayovers"],
        ["departure", "Departures"],
        ["checked_out", "Checked out"],
      ] as const,
    [],
  );
  const stageSummaries = useMemo(() => {
    const summaries = new Map<GuestStage, StageSummary>();

    for (const [stage] of groupedRows) {
      const stageRows = filteredRows.filter((row) => row.guest_stage === stage);
      summaries.set(stage, summarizeRows(stageRows));
    }

    return summaries;
  }, [filteredRows, groupedRows]);
  const activeStageSummaries = useMemo(
    () => ({
      arrival: summarizeRows(activeRows.filter((row) => row.guest_stage === "arrival")),
      stayover: summarizeRows(activeRows.filter((row) => row.guest_stage === "stayover")),
      departure: summarizeRows(activeRows.filter((row) => row.guest_stage === "departure")),
    }),
    [activeRows],
  );
  const automaticMealSeats = useMemo(
    () => ({
      breakfast: activeStageSummaries.stayover.guests + activeStageSummaries.departure.guests,
      lunch: activeStageSummaries.stayover.guests,
      dinner: activeStageSummaries.stayover.guests + activeStageSummaries.arrival.guests,
    }),
    [activeStageSummaries],
  );
  const effectiveMealSeats = {
    breakfast: mealSeatSummary?.breakfast_seats ?? automaticMealSeats.breakfast,
    lunch: mealSeatSummary?.lunch_seats ?? automaticMealSeats.lunch,
    dinner: mealSeatSummary?.dinner_seats ?? automaticMealSeats.dinner,
  };

  useEffect(() => {
    setBreakfastSeats(
      mealSeatSummary?.breakfast_seats === null || mealSeatSummary?.breakfast_seats === undefined
        ? ""
        : String(mealSeatSummary.breakfast_seats),
    );
    setLunchSeats(
      mealSeatSummary?.lunch_seats === null || mealSeatSummary?.lunch_seats === undefined
        ? ""
        : String(mealSeatSummary.lunch_seats),
    );
    setDinnerSeats(
      mealSeatSummary?.dinner_seats === null || mealSeatSummary?.dinner_seats === undefined
        ? ""
        : String(mealSeatSummary.dinner_seats),
    );
  }, [mealSeatSummary]);

  useEffect(() => {
    if (!companyId) return;

    void logViewEvent({
      companyId,
      resourceType: "in_house_daily",
      resourceId: reportDate,
      resourceLabel: `In-House Daily ${reportDate}`,
      metadata: {
        reportDate,
      },
    });
  }, [companyId, reportDate]);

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
    setAdults(1);
    setChildren(0);
    setPets(0);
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

    if ([adults, children, pets].some((count) => count < 0)) {
      toast.error("Guest counts cannot be negative");
      return;
    }

    setBusy(true);

    try {
      const { data: createdRow, error } = await supabase
        .from("in_house_daily")
        .insert({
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
          adults,
          children,
          pets,
          status: guestStage === "checked_out" ? "checked_out" : "active",
          created_by: user.id,
        })
        .select("id")
        .single();

      if (error) throw error;

      await logMutationEvent({
        companyId,
        action: "in_house_daily_row_created",
        resourceType: "in_house_daily",
        resourceId: createdRow.id,
        resourceLabel: selectedRoomLabel(rooms, roomId) ?? "In-house guest stay",
        metadata: {
          stage: guestStage,
          status: guestStage === "checked_out" ? "checked_out" : "active",
          roomId: roomId || null,
          roomName: selectedRoomLabel(rooms, roomId),
          adults,
          children,
          pets,
          arrivalDate: arrivalDate || null,
          departureDate: departureDate || null,
          hasActivities: Boolean(activitiesPlanned.trim()),
          hasDietaryInformation: Boolean(dietaryInformation.trim()),
          hasHousekeepingRequests: Boolean(housekeepingRequests.trim()),
          hasGeneralGuestInfo: Boolean(generalGuestInfo.trim()),
        },
      });

      resetForm();
      await qc.invalidateQueries({ queryKey: ["in-house", companyId] });
      toast.success("In-house guest added");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (row: InHouseRow, status: GuestStatus) => {
    const { error } = await supabase
      .from("in_house_daily")
      .update({
        status,
        guest_stage: status === "checked_out" ? "checked_out" : "stayover",
      })
      .eq("id", row.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action:
        status === "checked_out" ? "in_house_daily_row_checked_out" : "in_house_daily_row_restored",
      resourceType: "in_house_daily",
      resourceId: row.id,
      resourceLabel: inHouseRowLabel(row),
      metadata: {
        oldStatus: row.status,
        newStatus: status,
        oldStage: row.guest_stage,
        newStage: status === "checked_out" ? "checked_out" : "stayover",
        roomId: row.room_id,
        roomName: row.rooms?.name ?? null,
      },
    });

    await qc.invalidateQueries({ queryKey: ["in-house", companyId] });
    toast.success("Status updated");
  };

  const saveEdit = async () => {
    if (!editingRow) return;

    if (!editingRow.guest_name.trim()) {
      toast.error("Guest name is required");
      return;
    }

    if ([editingRow.adults, editingRow.children, editingRow.pets].some((count) => count < 0)) {
      toast.error("Guest counts cannot be negative");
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
        adults: editingRow.adults,
        children: editingRow.children,
        pets: editingRow.pets,
        status: editingRow.guest_stage === "checked_out" ? "checked_out" : "active",
      })
      .eq("id", editingRow.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action: "in_house_daily_row_updated",
      resourceType: "in_house_daily",
      resourceId: editingRow.id,
      resourceLabel: inHouseRowLabel(editingRow),
      metadata: {
        stage: editingRow.guest_stage,
        status: editingRow.guest_stage === "checked_out" ? "checked_out" : "active",
        roomId: editingRow.room_id,
        adults: editingRow.adults,
        children: editingRow.children,
        pets: editingRow.pets,
        hasActivities: Boolean(editingRow.activities_planned?.trim()),
        hasDietaryInformation: Boolean(editingRow.dietary_information?.trim()),
        hasHousekeepingRequests: Boolean(editingRow.housekeeping_requests?.trim()),
        hasGeneralGuestInfo: Boolean(editingRow.general_guest_info?.trim()),
      },
    });

    setEditingRow(null);
    await qc.invalidateQueries({ queryKey: ["in-house", companyId] });
    toast.success("Guest stay updated");
  };

  const removeRow = async (row: InHouseRow) => {
    const confirmed = window.confirm("Delete this in-house daily row?");
    if (!confirmed) return;

    const { error } = await supabase.from("in_house_daily").delete().eq("id", row.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action: "in_house_daily_row_deleted",
      resourceType: "in_house_daily",
      resourceId: row.id,
      resourceLabel: inHouseRowLabel(row),
      metadata: {
        stage: row.guest_stage,
        status: row.status,
        roomId: row.room_id,
        roomName: row.rooms?.name ?? null,
      },
    });

    await qc.invalidateQueries({ queryKey: ["in-house", companyId] });
    toast.success("Row deleted");
  };

  const saveMealSeats = async () => {
    if (!user || !companyId || !canManageMealSeats) return;

    const breakfast = parseOptionalCount(breakfastSeats);
    const lunch = parseOptionalCount(lunchSeats);
    const dinner = parseOptionalCount(dinnerSeats);

    if (breakfast === undefined || lunch === undefined || dinner === undefined) {
      toast.error("Meal seats must be whole numbers of zero or more");
      return;
    }

    setMealSeatsBusy(true);

    try {
      const { error } = await supabase.from("in_house_daily_summary").upsert(
        {
          company_id: companyId,
          report_date: reportDate,
          breakfast_seats: breakfast,
          lunch_seats: lunch,
          dinner_seats: dinner,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "company_id,report_date" },
      );

      if (error) throw error;

      await logMutationEvent({
        companyId,
        action: "meal_seats_updated",
        resourceType: "in_house_daily_summary",
        resourceId: reportDate,
        resourceLabel: `Meal seats ${reportDate}`,
        metadata: {
          reportDate,
          breakfastSeats: breakfast,
          lunchSeats: lunch,
          dinnerSeats: dinner,
          automaticBreakfast: automaticMealSeats.breakfast,
          automaticLunch: automaticMealSeats.lunch,
          automaticDinner: automaticMealSeats.dinner,
        },
      });

      await qc.invalidateQueries({
        queryKey: ["in-house-meal-seats", companyId, reportDate],
      });
      toast.success("Meal seats saved");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not save meal seats");
    } finally {
      setMealSeatsBusy(false);
    }
  };

  const resetMealSeats = async () => {
    if (!companyId || !canManageMealSeats) return;

    setMealSeatsBusy(true);

    try {
      const { error } = await supabase
        .from("in_house_daily_summary")
        .delete()
        .eq("company_id", companyId)
        .eq("report_date", reportDate);

      if (error) throw error;

      await logMutationEvent({
        companyId,
        action: "meal_seats_reset",
        resourceType: "in_house_daily_summary",
        resourceId: reportDate,
        resourceLabel: `Meal seats ${reportDate}`,
        metadata: {
          reportDate,
          automaticBreakfast: automaticMealSeats.breakfast,
          automaticLunch: automaticMealSeats.lunch,
          automaticDinner: automaticMealSeats.dinner,
        },
      });

      setBreakfastSeats("");
      setLunchSeats("");
      setDinnerSeats("");
      await qc.invalidateQueries({
        queryKey: ["in-house-meal-seats", companyId, reportDate],
      });
      toast.success("Meal seats reset to automatic calculation");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not reset meal seats");
    } finally {
      setMealSeatsBusy(false);
    }
  };

  const printInHouseDaily = async () => {
    if (companyId) {
      await logPrintEvent({
        companyId,
        resourceType: "in_house_daily",
        resourceId: reportDate,
        resourceLabel: `In-House Daily ${reportDate}`,
        metadata: {
          reportDate,
          activeRows: activeRows.length,
          breakfastSeats: effectiveMealSeats.breakfast,
          lunchSeats: effectiveMealSeats.lunch,
          dinnerSeats: effectiveMealSeats.dinner,
        },
      });
    }

    window.print();
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">In-House Daily</h1>
            <p className="text-sm text-muted-foreground">
              Track arrivals, stayovers, departures, guest notes, dietary details and housekeeping
              requests.
            </p>
          </div>

          <Button variant="outline" onClick={printInHouseDaily}>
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
              <th className="border p-1 text-left">Adults</th>
              <th className="border p-1 text-left">Children</th>
              <th className="border p-1 text-left">Pets</th>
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
            {(["arrival", "stayover", "departure"] as const).map((stage) => {
              const summary = activeStageSummaries[stage];

              return (
                <Fragment key={stage}>
                  <tr>
                    <th className="border bg-muted p-2 text-left text-xs" colSpan={13}>
                      {stageLabel(stage)} — {formatStageSummary(summary)}
                    </th>
                  </tr>
                  {summary.rows.length === 0 ? (
                    <tr>
                      <td className="border p-2 text-muted-foreground" colSpan={13}>
                        No {stageLabel(stage).toLowerCase()}.
                      </td>
                    </tr>
                  ) : (
                    summary.rows.map((row) => (
                      <tr key={row.id}>
                        <td className="border p-1 align-top">{row.rooms?.name ?? "—"}</td>
                        <td className="border p-1 align-top">{row.guest_name}</td>
                        <td className="border p-1 align-top">{row.adults}</td>
                        <td className="border p-1 align-top">{row.children}</td>
                        <td className="border p-1 align-top">{row.pets}</td>
                        <td className="border p-1 align-top">{row.new_guest}</td>
                        <td className="border p-1 align-top">{row.arrival_date ?? "—"}</td>
                        <td className="border p-1 align-top">{row.departure_date ?? "—"}</td>
                        <td className="border p-1 align-top">{row.stay_duration ?? "—"}</td>
                        <td className="border p-1 align-top">{row.activities_planned ?? "—"}</td>
                        <td className="border p-1 align-top">{row.dietary_information ?? "—"}</td>
                        <td className="border p-1 align-top">{row.housekeeping_requests ?? "—"}</td>
                        <td className="border p-1 align-top">{row.general_guest_info ?? "—"}</td>
                      </tr>
                    ))
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>

        <div className="mt-5 break-inside-avoid">
          <h2 className="mb-2 text-lg font-semibold">Meal Seats Required</h2>
          <div className="grid grid-cols-3 gap-3">
            <PrintMealSeat label="Breakfast seats" value={effectiveMealSeats.breakfast} />
            <PrintMealSeat label="Lunch seats" value={effectiveMealSeats.lunch} />
            <PrintMealSeat label="Dinner seats" value={effectiveMealSeats.dinner} />
          </div>
        </div>
      </div>

      <Card className="print:hidden">
        <CardHeader>
          <CardTitle>Add in-house guest</CardTitle>
          <CardDescription>Add one row per occupied room or active guest stay.</CardDescription>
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

            <div className="grid gap-4 sm:grid-cols-3">
              <CountInput label="Adults" value={adults} onChange={setAdults} />
              <CountInput label="Children" value={children} onChange={setChildren} />
              <CountInput label="Pets" value={pets} onChange={setPets} />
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
                    <th className="px-4 py-3">Occupancy</th>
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
                  {groupedRows.map(([stage, label]) => {
                    const summary = stageSummaries.get(stage)!;
                    if (summary.rows.length === 0) return null;

                    return (
                      <Fragment key={stage}>
                        <tr className="border-y bg-muted/50">
                          <th className="px-4 py-3 text-left" colSpan={10}>
                            {label} — {formatStageSummary(summary)}
                          </th>
                        </tr>
                        {summary.rows.map((row) => (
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

                            <td className="px-4 py-4 align-top text-muted-foreground">
                              <p>{row.adults} adults</p>
                              <p>{row.children} children</p>
                              <p>{row.pets} pets</p>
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
                              {row.stay_duration && (
                                <p className="mt-1 text-xs">{row.stay_duration}</p>
                              )}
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
                                      row,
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
                                  onClick={() => removeRow(row)}
                                >
                                  Delete
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="print:hidden">
        <CardHeader>
          <CardTitle>Meal Seats Required</CardTitle>
          <CardDescription>
            Automatic totals include stayovers for every meal, arrivals for dinner, and departures
            for breakfast. Pets are excluded.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {canManageMealSeats ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <MealSeatInput
                  label="Breakfast seats"
                  value={breakfastSeats}
                  automaticValue={automaticMealSeats.breakfast}
                  onChange={setBreakfastSeats}
                />
                <MealSeatInput
                  label="Lunch seats"
                  value={lunchSeats}
                  automaticValue={automaticMealSeats.lunch}
                  onChange={setLunchSeats}
                />
                <MealSeatInput
                  label="Dinner seats"
                  value={dinnerSeats}
                  automaticValue={automaticMealSeats.dinner}
                  onChange={setDinnerSeats}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button onClick={saveMealSeats} disabled={mealSeatsBusy}>
                  {mealSeatsBusy ? "Saving..." : "Save meal seats"}
                </Button>
                <Button
                  variant="outline"
                  onClick={resetMealSeats}
                  disabled={mealSeatsBusy || !mealSeatSummary}
                >
                  Reset to automatic calculation
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <MealSeatDisplay label="Breakfast seats" value={effectiveMealSeats.breakfast} />
              <MealSeatDisplay label="Lunch seats" value={effectiveMealSeats.lunch} />
              <MealSeatDisplay label="Dinner seats" value={effectiveMealSeats.dinner} />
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
                    onChange={(e) => setEditingRow({ ...editingRow, guest_name: e.target.value })}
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
                <EditInput
                  label="Arrival date"
                  type="date"
                  value={editingRow.arrival_date ?? ""}
                  onChange={(v) => setEditingRow({ ...editingRow, arrival_date: v })}
                />
                <EditInput
                  label="Departure date"
                  type="date"
                  value={editingRow.departure_date ?? ""}
                  onChange={(v) => setEditingRow({ ...editingRow, departure_date: v })}
                />
                <EditInput
                  label="Duration"
                  value={editingRow.stay_duration ?? ""}
                  onChange={(v) => setEditingRow({ ...editingRow, stay_duration: v })}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <CountInput
                  label="Adults"
                  value={editingRow.adults}
                  onChange={(value) => setEditingRow({ ...editingRow, adults: value })}
                />
                <CountInput
                  label="Children"
                  value={editingRow.children}
                  onChange={(value) => setEditingRow({ ...editingRow, children: value })}
                />
                <CountInput
                  label="Pets"
                  value={editingRow.pets}
                  onChange={(value) => setEditingRow({ ...editingRow, pets: value })}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <EditArea
                  label="Activities planned"
                  value={editingRow.activities_planned ?? ""}
                  onChange={(v) => setEditingRow({ ...editingRow, activities_planned: v })}
                />
                <EditArea
                  label="Dietary information"
                  value={editingRow.dietary_information ?? ""}
                  onChange={(v) => setEditingRow({ ...editingRow, dietary_information: v })}
                />
                <EditArea
                  label="Housekeeping requests"
                  value={editingRow.housekeeping_requests ?? ""}
                  onChange={(v) => setEditingRow({ ...editingRow, housekeeping_requests: v })}
                />
                <EditArea
                  label="General guest information"
                  value={editingRow.general_guest_info ?? ""}
                  onChange={(v) => setEditingRow({ ...editingRow, general_guest_info: v })}
                />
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

function CountInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input
        type="number"
        min={0}
        step={1}
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      />
    </div>
  );
}

function MealSeatInput({
  label,
  value,
  automaticValue,
  onChange,
}: {
  label: string;
  value: string;
  automaticValue: number;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input
        type="number"
        min={0}
        step={1}
        value={value}
        placeholder={String(automaticValue)}
        onChange={(e) => onChange(e.target.value)}
      />
      <p className="text-xs text-muted-foreground">
        {value === "" ? `Automatic: ${automaticValue}` : "Manual override"}
      </p>
    </div>
  );
}

function MealSeatDisplay({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

function PrintMealSeat({ label, value }: { label: string; value: number }) {
  return (
    <div className="border p-3">
      <p className="text-xs">{label}</p>
      <p className="text-xl font-bold">{value}</p>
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

function stageLabel(stage: "arrival" | "stayover" | "departure") {
  if (stage === "arrival") return "Arrivals";
  if (stage === "stayover") return "Stayovers";
  return "Departures";
}

function summarizeRows(rows: InHouseRow[]): StageSummary {
  const totals = rows.reduce(
    (summary, row) => ({
      adults: summary.adults + row.adults,
      children: summary.children + row.children,
      pets: summary.pets + row.pets,
    }),
    { adults: 0, children: 0, pets: 0 },
  );

  return {
    rows,
    rooms: rows.length,
    ...totals,
    guests: totals.adults + totals.children,
  };
}

function formatStageSummary(summary: StageSummary) {
  return `${summary.rooms} rooms / ${summary.adults} adults / ${summary.children} children / ${summary.pets} pets / ${summary.guests} guests`;
}

function parseOptionalCount(value: string) {
  if (value.trim() === "") return null;

  const count = Number(value);
  if (!Number.isInteger(count) || count < 0) return undefined;
  return count;
}

function getLocalDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function selectedRoomLabel(rooms: Room[], roomId: string) {
  return rooms.find((room) => room.id === roomId)?.name ?? null;
}

function inHouseRowLabel(row: InHouseRow) {
  return row.rooms?.name ?? `${formatStage(row.guest_stage)} stay`;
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
    status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700";

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>
      {status === "active" ? "Active" : "Checked out"}
    </span>
  );
}
