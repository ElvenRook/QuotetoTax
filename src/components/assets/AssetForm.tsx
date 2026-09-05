"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Select } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";

interface AssetFormProps {
  mode: "create" | "edit";
  initialData?: {
    id: string;
    name: string;
    description: string | null;
    purchaseDate: string | null;
    purchaseCostPence: number;
    depreciationMethod: string;
    usefulLifeMonths: number;
  };
  onSaved?: () => void;
}

function penceToInput(pence: number): string {
  return (pence / 100).toFixed(2);
}

function inputToPence(value: string): number {
  const num = parseFloat(value);
  if (isNaN(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

export function AssetForm({ mode, initialData, onSaved }: AssetFormProps) {
  const router = useRouter();
  const [name, setName] = useState(initialData?.name ?? "");
  const [description, setDescription] = useState(initialData?.description ?? "");
  const [purchaseDate, setPurchaseDate] = useState(
    initialData?.purchaseDate ? new Date(initialData.purchaseDate).toISOString().split("T")[0] : "",
  );
  const [costInput, setCostInput] = useState(
    initialData ? penceToInput(initialData.purchaseCostPence) : "",
  );
  const [method, setMethod] = useState(initialData?.depreciationMethod ?? "STRAIGHT_LINE");
  const [lifeMonths, setLifeMonths] = useState(String(initialData?.usefulLifeMonths ?? 60));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const costPence = inputToPence(costInput);
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    if (costPence <= 0) {
      setError("Purchase cost must be greater than zero");
      return;
    }

    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        description: description.trim() || null,
        purchaseDate: purchaseDate || null,
        purchaseCostPence: costPence,
        depreciationMethod: method,
        usefulLifeMonths: parseInt(lifeMonths, 10) || 60,
      };

      if (mode === "create") {
        const data = await clientApi<{ asset: { id: string } }>("/api/assets", {
          method: "POST",
          body: JSON.stringify(body),
        });
        if (onSaved) {
          onSaved();
        } else {
          router.push(`/assets/${data.asset.id}`);
        }
      } else {
        await clientApi(`/api/assets/${initialData!.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        if (onSaved) {
          onSaved();
        } else {
          router.push(`/assets/${initialData!.id}`);
        }
      }
    } catch (e) {
      setError(errorMessage(e, "Failed to save asset"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-4 sm:p-6">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="name">
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Power drill, Van, Scaffold"
              required
            />
          </Field>

          <Field label="Purchase date" htmlFor="purchaseDate">
            <Input
              id="purchaseDate"
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
            />
          </Field>
        </div>

        <Field label="Description" htmlFor="description">
          <Input
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional notes about this asset"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Purchase cost (£)" htmlFor="cost">
            <Input
              id="cost"
              type="number"
              step="0.01"
              min="0.01"
              value={costInput}
              onChange={(e) => setCostInput(e.target.value)}
              placeholder="0.00"
              required
            />
          </Field>

          <Field label="Depreciation method" htmlFor="method">
            <Select id="method" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="STRAIGHT_LINE">Straight line</option>
              <option value="REDUCING_BALANCE">Reducing balance</option>
            </Select>
          </Field>

          <Field label="Useful life (months)" htmlFor="life">
            <Input
              id="life"
              type="number"
              min="1"
              max="600"
              value={lifeMonths}
              onChange={(e) => setLifeMonths(e.target.value)}
            />
          </Field>
        </div>

        <div className="flex items-center gap-3 pt-2">
          <Button type="submit" variant="primary" loading={saving} loadingLabel="Saving…">
            {mode === "create" ? "Create asset" : "Save changes"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              if (onSaved) onSaved();
              else router.back();
            }}
          >
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
