"use client";

import { useState } from "react";
import { Pencil, Trash2, Check, X, AlertTriangle, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";

export interface DetectedRoom {
  id: string;
  name: string;
  type: string;
  areaM2: number;
  perimeterM: number;
  wallAreaM2: number;
  ceilingHeightM: number;
  widthM: number;
  lengthM: number;
  doorCount: number;
  windowCount: number;
  windowAreaM2: number;
  confidence: number;
  notes?: string;
  isManual?: boolean;
  floorTag?: string;
}

interface FloorPlanRoomListProps {
  rooms: DetectedRoom[];
  onChange: (rooms: DetectedRoom[]) => void;
  readonly?: boolean;
  onAddRoom?: () => void;
}

const ROOM_TYPE_LABELS: Record<string, string> = {
  bedroom: "Bedroom",
  bathroom: "Bathroom",
  kitchen: "Kitchen",
  living_room: "Living Room",
  dining_room: "Dining Room",
  hallway: "Hallway",
  utility: "Utility",
  garage: "Garage",
  office: "Office",
  loft: "Loft",
  conservatory: "Conservatory",
  other: "Other",
};

const ROOM_TYPE_COLORS: Record<string, string> = {
  bedroom: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  bathroom: "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300",
  kitchen: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  living_room: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  dining_room: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  hallway: "bg-slate-100 text-slate-800 dark:text-zinc-200 dark:bg-slate-800 dark:text-slate-300",
  utility: "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300",
  garage: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-300",
  office: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300",
  loft: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  conservatory: "bg-lime-100 text-lime-800 dark:bg-lime-900/40 dark:text-lime-300",
  other: "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300",
};

export function FloorPlanRoomList({ rooms, onChange, readonly, onAddRoom }: FloorPlanRoomListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Partial<DetectedRoom>>({});

  const totalArea = rooms.reduce((sum, r) => sum + r.areaM2, 0);
  const totalWallArea = rooms.reduce((sum, r) => sum + r.wallAreaM2, 0);
  const lowConfidence = rooms.filter(r => r.confidence < 0.7);

  const startEdit = (room: DetectedRoom) => {
    setEditingId(room.id);
    setEditValues({ ...room });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValues({});
  };

  const saveEdit = () => {
    if (!editingId || !editValues.name) return;
    const updated = rooms.map(r => {
      if (r.id !== editingId) return r;

      const edited = {
        ...r,
        name: editValues.name ?? r.name,
        type: editValues.type ?? r.type,
        areaM2: editValues.areaM2 ?? r.areaM2,
        perimeterM: editValues.perimeterM ?? r.perimeterM,
        wallAreaM2: editValues.wallAreaM2 ?? r.wallAreaM2,
        ceilingHeightM: editValues.ceilingHeightM ?? r.ceilingHeightM,
        widthM: editValues.widthM ?? r.widthM,
        lengthM: editValues.lengthM ?? r.lengthM,
        doorCount: editValues.doorCount ?? r.doorCount,
        windowCount: editValues.windowCount ?? r.windowCount,
        windowAreaM2: editValues.windowAreaM2 ?? r.windowAreaM2,
        notes: editValues.notes ?? r.notes,
        floorTag: editValues.floorTag ?? r.floorTag,
      };

      // Auto-recalculate wall area when perimeter or ceiling height changes
      if (editValues.perimeterM !== undefined || editValues.ceilingHeightM !== undefined) {
        const grossWall = edited.perimeterM * edited.ceilingHeightM;
        const doorArea = edited.doorCount * 1.95;
        const windowArea = edited.windowAreaM2;
        edited.wallAreaM2 = Math.round(Math.max(0, grossWall - doorArea - windowArea) * 100) / 100;
      }

      // Auto-recalculate area from width × length
      if (editValues.widthM !== undefined || editValues.lengthM !== undefined) {
        const derived = edited.widthM * edited.lengthM;
        if (derived > 0) edited.areaM2 = Math.round(derived * 100) / 100;
      }

      return edited;
    });
    onChange(updated);
    cancelEdit();
  };

  const deleteRoom = (id: string) => {
    onChange(rooms.filter(r => r.id !== id));
  };

  if (rooms.length === 0) {
    return (
      <div className="text-center py-6">
        <p className="text-sm text-slate-500 dark:text-zinc-400 mb-3">
          No rooms detected yet.
        </p>
        {onAddRoom && (
          <Button variant="secondary" size="sm" onClick={onAddRoom} icon={<Plus className="size-4" />}>
            Add room manually
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-medium text-slate-900 dark:text-zinc-100">
          {rooms.length} room{rooms.length !== 1 ? "s" : ""} detected
        </span>
        <span className="text-slate-500 dark:text-zinc-400">
          {totalArea.toFixed(1)} m² total
        </span>
        <span className="text-slate-500 dark:text-zinc-400">
          {totalWallArea.toFixed(1)} m² wall area
        </span>
        {lowConfidence.length > 0 && (
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
            <AlertTriangle className="size-3.5" />
            {lowConfidence.length} low confidence
          </span>
        )}
      </div>

      {/* Room table — responsive: table on desktop, cards on mobile */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-zinc-700">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
              <th className="px-3 py-2">Room</th>
              <th className="px-3 py-2 text-right">Area</th>
              <th className="px-3 py-2 text-right">Walls</th>
              <th className="px-3 py-2 text-right">Doors</th>
              <th className="px-3 py-2 text-right">Windows</th>
              <th className="px-3 py-2 text-right">Conf.</th>
              {!readonly && <th className="px-3 py-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
            {rooms.map((room) => (
              <tr
                key={room.id}
                className="group hover:bg-slate-50 dark:hover:bg-zinc-800/50"
              >
                {editingId === room.id ? (
                  <>
                    <td className="px-3 py-2">
                      <div className="flex flex-col gap-1">
                        <Input
                          value={editValues.name ?? ""}
                          onChange={(e) => setEditValues({ ...editValues, name: e.target.value })}
                          className="h-8 text-xs"
                        />
                        <select
                          value={editValues.type ?? room.type}
                          onChange={(e) => setEditValues({ ...editValues, type: e.target.value })}
                          className="h-8 rounded border border-slate-500 px-2 text-xs dark:border-zinc-500 dark:bg-zinc-800"
                        >
                          {Object.entries(ROOM_TYPE_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>{v}</option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        step="0.1"
                        value={editValues.areaM2 ?? room.areaM2}
                        onChange={(e) => setEditValues({ ...editValues, areaM2: parseFloat(e.target.value) || 0 })}
                        className="h-8 w-20 text-xs text-right"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        step="0.1"
                        value={editValues.wallAreaM2 ?? room.wallAreaM2}
                        onChange={(e) => setEditValues({ ...editValues, wallAreaM2: parseFloat(e.target.value) || 0 })}
                        className="h-8 w-20 text-xs text-right"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        value={editValues.doorCount ?? room.doorCount}
                        onChange={(e) => setEditValues({ ...editValues, doorCount: parseInt(e.target.value) || 0 })}
                        className="h-8 w-16 text-xs text-right"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        value={editValues.windowCount ?? room.windowCount}
                        onChange={(e) => setEditValues({ ...editValues, windowCount: parseInt(e.target.value) || 0 })}
                        className="h-8 w-16 text-xs text-right"
                      />
                    </td>
                    <td className="px-3 py-2 text-right text-xs text-slate-500 dark:text-zinc-400">
                      {Math.round(room.confidence * 100)}%
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1">
                        <Button aria-label="Save room changes" size="sm" variant="ghost" onClick={saveEdit} className="h-7 w-7 p-0">
                          <Check className="size-3.5 text-green-700 dark:text-green-400" />
                        </Button>
                        <Button aria-label="Cancel room changes" size="sm" variant="ghost" onClick={cancelEdit} className="h-7 w-7 p-0">
                          <X className="size-3.5 text-slate-500 dark:text-zinc-400" />
                        </Button>
                      </div>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-medium", ROOM_TYPE_COLORS[room.type] ?? ROOM_TYPE_COLORS.other)}>
                          {ROOM_TYPE_LABELS[room.type] ?? room.type}
                        </span>
                        <span className="font-medium text-slate-900 dark:text-zinc-100">{room.name}</span>
                        {room.isManual && (
                          <span className="text-[10px] text-text-muted">(manual)</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-zinc-300">
                      {room.areaM2.toFixed(1)} m²
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-zinc-300">
                      {room.wallAreaM2.toFixed(1)} m²
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-zinc-300">
                      {room.doorCount}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-zinc-300">
                      {room.windowCount}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span className={cn(
                        "text-xs",
                        room.confidence >= 0.8 ? "text-green-700 dark:text-green-400" :
                        room.confidence >= 0.6 ? "text-amber-700 dark:text-amber-400" :
                        "text-red-600 dark:text-red-400",
                      )}>
                        {Math.round(room.confidence * 100)}%
                      </span>
                    </td>
                    {!readonly && (
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button aria-label={`Edit ${room.name}`} size="sm" variant="ghost" onClick={() => startEdit(room)} className="h-7 w-7 p-0">
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button aria-label={`Delete ${room.name}`} size="sm" variant="ghost" onClick={() => deleteRoom(room.id)} className="h-7 w-7 p-0">
                            <Trash2 className="size-3.5 text-red-500" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add room button */}
      {!readonly && onAddRoom && (
        <Button variant="secondary" size="sm" onClick={onAddRoom} icon={<Plus className="size-4" />}>
          Add room manually
        </Button>
      )}
    </div>
  );
}
