import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { getBusinessIdForOwner } from "@/server/businesses";
import { calculateDepreciation, accumulatedDepreciation, type DepreciableAsset } from "@/lib/depreciation";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AssetDto {
  id: string;
  businessId: string;
  name: string;
  description: string | null;
  purchaseDate: string | null;
  purchaseCostPence: number;
  depreciationMethod: string;
  usefulLifeMonths: number;
  status: string;
  currentValuePence: number;
  accumulatedDepreciationPence: number;
  createdAt: string;
  updatedAt: string;
}

export interface AssetListItem {
  id: string;
  name: string;
  description: string | null;
  purchaseDate: string | null;
  purchaseCostPence: number;
  status: string;
  currentValuePence: number;
  createdAt: string;
}

export interface JobAssetDto {
  id: string;
  jobId: string;
  assetId: string;
  assignedAt: string;
  returnedAt: string | null;
  asset: AssetListItem;
}

// ---------------------------------------------------------------------------
// Serializer
// ---------------------------------------------------------------------------

function toDepreciableAsset(row: {
  purchaseCostPence: bigint;
  depreciationMethod: string;
  usefulLifeMonths: number;
  purchaseDate: Date | null;
}): DepreciableAsset {
  return {
    purchaseCostPence: row.purchaseCostPence,
    depreciationMethod: row.depreciationMethod as DepreciableAsset["depreciationMethod"],
    usefulLifeMonths: row.usefulLifeMonths,
    purchaseDate: row.purchaseDate,
  };
}

function serializeAsset(row: {
  id: string;
  businessId: string;
  name: string;
  description: string | null;
  purchaseDate: Date | null;
  purchaseCostPence: bigint;
  depreciationMethod: string;
  usefulLifeMonths: number;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}): AssetDto {
  const depreciable = toDepreciableAsset(row);
  const currentValue = calculateDepreciation(depreciable);
  const accumulated = accumulatedDepreciation(depreciable);

  return {
    id: row.id,
    businessId: row.businessId,
    name: row.name,
    description: row.description,
    purchaseDate: row.purchaseDate?.toISOString() ?? null,
    purchaseCostPence: Number(row.purchaseCostPence),
    depreciationMethod: row.depreciationMethod,
    usefulLifeMonths: row.usefulLifeMonths,
    status: row.status,
    currentValuePence: Number(currentValue),
    accumulatedDepreciationPence: Number(accumulated),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeAssetListItem(row: {
  id: string;
  name: string;
  description: string | null;
  purchaseDate: Date | null;
  purchaseCostPence: bigint;
  status: string;
  createdAt: Date;
}): AssetListItem {
  const depreciable = toDepreciableAsset({
    purchaseCostPence: row.purchaseCostPence,
    depreciationMethod: "STRAIGHT_LINE",
    usefulLifeMonths: 60,
    purchaseDate: row.purchaseDate,
  });
  const currentValue = calculateDepreciation(depreciable);

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    purchaseDate: row.purchaseDate?.toISOString() ?? null,
    purchaseCostPence: Number(row.purchaseCostPence),
    status: row.status,
    currentValuePence: Number(currentValue),
    createdAt: row.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

export async function createAsset(
  ownerId: string,
  data: {
    name: string;
    description?: string;
    purchaseDate?: Date;
    purchaseCostPence: number;
    depreciationMethod?: string;
    usefulLifeMonths?: number;
  },
): Promise<AssetDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const validMethods = ["STRAIGHT_LINE", "REDUCING_BALANCE"] as const;
  const method = (data.depreciationMethod ?? "STRAIGHT_LINE") as "STRAIGHT_LINE" | "REDUCING_BALANCE";
  if (!validMethods.includes(method)) {
    throw new ApiError("Invalid depreciation method", 400);
  }
  if (data.purchaseCostPence <= 0) {
    throw new ApiError("Purchase cost must be positive", 400);
  }
  if (data.usefulLifeMonths !== undefined && data.usefulLifeMonths <= 0) {
    throw new ApiError("Useful life must be positive", 400);
  }

  const asset = await db.asset.create({
    data: {
      businessId,
      name: data.name.trim(),
      description: data.description?.trim() ?? null,
      purchaseDate: data.purchaseDate ?? null,
      purchaseCostPence: BigInt(Math.round(data.purchaseCostPence)),
      depreciationMethod: method,
      usefulLifeMonths: data.usefulLifeMonths ?? 60,
      status: "ACTIVE",
    },
  });

  return serializeAsset(asset);
}

export async function listAssets(
  ownerId: string,
  filters?: { status?: string },
): Promise<AssetListItem[]> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const where: Record<string, unknown> = { businessId };
  if (filters?.status) {
    where.status = filters.status;
  }

  const assets = await db.asset.findMany({
    where,
    orderBy: { createdAt: "desc" },
  });

  return assets.map(serializeAssetListItem);
}

export async function getAssetForOwner(
  ownerId: string,
  assetId: string,
): Promise<AssetDto & { jobHistory: JobAssetDto[] }> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const asset = await db.asset.findFirst({
    where: { id: assetId, businessId },
    include: {
      jobAssets: {
        include: {
          job: {
            select: {
              id: true,
              title: true,
              status: true,
              quotation: { select: { quoteNumber: true } },
            },
          },
        },
        orderBy: { assignedAt: "desc" },
      },
    },
  });
  if (!asset) throw new ApiError("Asset not found", 404);

  const jobHistory: JobAssetDto[] = asset.jobAssets.map((ja) => ({
    id: ja.id,
    jobId: ja.jobId,
    assetId: ja.assetId,
    assignedAt: ja.assignedAt.toISOString(),
    returnedAt: ja.returnedAt?.toISOString() ?? null,
    asset: {
      id: asset.id,
      name: asset.name,
      description: asset.description,
      purchaseDate: asset.purchaseDate?.toISOString() ?? null,
      purchaseCostPence: Number(asset.purchaseCostPence),
      status: asset.status,
      currentValuePence: 0,
      createdAt: asset.createdAt.toISOString(),
    },
  }));

  const serialized = serializeAsset(asset);
  return { ...serialized, jobHistory };
}

export async function updateAsset(
  ownerId: string,
  assetId: string,
  data: {
    name?: string;
    description?: string | null;
    purchaseDate?: Date | null;
    purchaseCostPence?: number;
    depreciationMethod?: string;
    usefulLifeMonths?: number;
  },
): Promise<AssetDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const existing = await db.asset.findFirst({
    where: { id: assetId, businessId },
  });
  if (!existing) throw new ApiError("Asset not found", 404);

  const updateData: Record<string, unknown> = {};
  if (data.name !== undefined) updateData.name = data.name.trim();
  if (data.description !== undefined) updateData.description = data.description?.trim() ?? null;
  if (data.purchaseDate !== undefined) updateData.purchaseDate = data.purchaseDate;
  if (data.purchaseCostPence !== undefined) {
    if (data.purchaseCostPence <= 0) throw new ApiError("Purchase cost must be positive", 400);
    updateData.purchaseCostPence = BigInt(Math.round(data.purchaseCostPence));
  }
  if (data.depreciationMethod !== undefined) {
    const validMethods = ["STRAIGHT_LINE", "REDUCING_BALANCE"] as const;
    if (!validMethods.includes(data.depreciationMethod as "STRAIGHT_LINE" | "REDUCING_BALANCE")) {
      throw new ApiError("Invalid depreciation method", 400);
    }
    updateData.depreciationMethod = data.depreciationMethod as "STRAIGHT_LINE" | "REDUCING_BALANCE";
  }
  if (data.usefulLifeMonths !== undefined) {
    if (data.usefulLifeMonths <= 0) throw new ApiError("Useful life must be positive", 400);
    updateData.usefulLifeMonths = data.usefulLifeMonths;
  }

  const asset = await db.asset.update({
    where: { id: assetId },
    data: updateData,
  });

  return serializeAsset(asset);
}

export async function retireAsset(ownerId: string, assetId: string): Promise<AssetDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const existing = await db.asset.findFirst({
    where: { id: assetId, businessId },
    include: { jobAssets: { where: { returnedAt: null } } },
  });
  if (!existing) throw new ApiError("Asset not found", 404);

  if (existing.jobAssets.length > 0) {
    throw new ApiError("Cannot retire an asset that is assigned to an active job. Unassign it first.", 409);
  }

  const asset = await db.asset.update({
    where: { id: assetId },
    data: { status: "RETIRED" },
  });

  return serializeAsset(asset);
}

export async function disposeAsset(
  ownerId: string,
  assetId: string,
  _disposalDate?: Date,
): Promise<AssetDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const existing = await db.asset.findFirst({
    where: { id: assetId, businessId },
    include: { jobAssets: { where: { returnedAt: null } } },
  });
  if (!existing) throw new ApiError("Asset not found", 404);

  if (existing.jobAssets.length > 0) {
    throw new ApiError("Cannot dispose of an asset that is assigned to an active job. Unassign it first.", 409);
  }

  const asset = await db.asset.update({
    where: { id: assetId },
    data: { status: "DISPOSED" },
  });

  return serializeAsset(asset);
}

// ---------------------------------------------------------------------------
// Job ↔ Asset Assignment
// ---------------------------------------------------------------------------

export async function assignAssetToJob(
  ownerId: string,
  jobId: string,
  assetId: string,
): Promise<JobAssetDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const job = await db.jobCosting.findFirst({ where: { id: jobId, businessId } });
  if (!job) throw new ApiError("Job not found", 404);

  const asset = await db.asset.findFirst({ where: { id: assetId, businessId } });
  if (!asset) throw new ApiError("Asset not found", 404);
  if (asset.status !== "ACTIVE") throw new ApiError("Can only assign active assets", 409);

  const existing = await db.jobAsset.findFirst({ where: { jobId, assetId } });
  if (existing) throw new ApiError("Asset is already assigned to this job", 409);

  const jobAsset = await db.jobAsset.create({
    data: { jobId, assetId },
    include: {
      asset: {
        select: {
          id: true, name: true, description: true, purchaseDate: true,
          purchaseCostPence: true, status: true, createdAt: true,
        },
      },
    },
  });

  return {
    id: jobAsset.id,
    jobId: jobAsset.jobId,
    assetId: jobAsset.assetId,
    assignedAt: jobAsset.assignedAt.toISOString(),
    returnedAt: jobAsset.returnedAt?.toISOString() ?? null,
    asset: serializeAssetListItem(jobAsset.asset),
  };
}

export async function unassignAssetFromJob(
  ownerId: string,
  jobId: string,
  assetId: string,
): Promise<void> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const jobAsset = await db.jobAsset.findFirst({
    where: { jobId, assetId, job: { businessId } },
  });
  if (!jobAsset) throw new ApiError("Asset assignment not found", 404);

  await db.jobAsset.delete({ where: { id: jobAsset.id } });
}

export async function listJobAssets(
  ownerId: string,
  jobId: string,
): Promise<JobAssetDto[]> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const job = await db.jobCosting.findFirst({ where: { id: jobId, businessId } });
  if (!job) throw new ApiError("Job not found", 404);

  const jobAssets = await db.jobAsset.findMany({
    where: { jobId },
    include: {
      asset: {
        select: {
          id: true, name: true, description: true, purchaseDate: true,
          purchaseCostPence: true, status: true, createdAt: true,
        },
      },
    },
    orderBy: { assignedAt: "desc" },
  });

  return jobAssets.map((ja) => ({
    id: ja.id,
    jobId: ja.jobId,
    assetId: ja.assetId,
    assignedAt: ja.assignedAt.toISOString(),
    returnedAt: ja.returnedAt?.toISOString() ?? null,
    asset: serializeAssetListItem(ja.asset),
  }));
}

export async function listAvailableAssets(
  ownerId: string,
  jobId: string,
): Promise<AssetListItem[]> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const assignedAssetIds = await db.jobAsset.findMany({
    where: { jobId, returnedAt: null },
    select: { assetId: true },
  });
  const excludeIds = assignedAssetIds.map((a) => a.assetId);

  const assets = await db.asset.findMany({
    where: {
      businessId,
      status: "ACTIVE",
      id: excludeIds.length > 0 ? { notIn: excludeIds } : undefined,
    },
    orderBy: { name: "asc" },
  });

  return assets.map(serializeAssetListItem);
}
