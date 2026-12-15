import { ERROR_CODES } from "#shared/constants/error-codes";
import { ISBN_NOT_FOUND_MESSAGE } from "#shared/constants/listing";
import type {
  AdminListingDetail,
  AdminListingSummary,
  Page,
  PageQuery,
} from "#shared/types/admin";
import type { AuthContext } from "#shared/types/auth";
import type {
  CreateListingInput,
  EditListingInput,
  IsbnLookupDto,
  ListingActor,
  ListingDto,
  RelistListingInput,
} from "#shared/types/listing";
import { createListingError } from "./listing.errors";
import { ListingPolicy } from "./listing.policy";
import type {
  ListingRecord,
  ListingServiceDependencies,
} from "./listing.ports";

/**
 * Public entry point for the Listing module (SDS-MOD-02 §4.2).
 * Coordinates authorization, domain policies, image verification, and repository calls.
 */
export class ListingService {
  constructor(private readonly deps: ListingServiceDependencies) {}

  async lookupBookByIsbn(
    actor: ListingActor,
    isbn13: string,
  ): Promise<IsbnLookupDto> {
    ListingPolicy.assertActorAccess(actor, { requireVerified: true });

    const candidate = await this.deps.externalBookClient.lookupByIsbn(isbn13);
    if (!candidate) {
      return { found: false, message: ISBN_NOT_FOUND_MESSAGE };
    }

    return {
      found: true,
      book: {
        title: candidate.title,
        author: candidate.author,
        publisher: candidate.publisher,
        coverUrl: candidate.coverUrl,
      },
    };
  }

  async listMyListings(actor: ListingActor): Promise<ListingDto[]> {
    ListingPolicy.assertActorAccess(actor, { requireVerified: false });

    const records = await this.deps.repository.findOwnedListings(actor.userId);
    return records.map((record) => this.toListingDto(record));
  }

  async getMyListing(
    actor: ListingActor,
    listingId: string,
  ): Promise<ListingDto> {
    ListingPolicy.assertActorAccess(actor, { requireVerified: false });

    const record = await this.requireOwnedListing(actor.userId, listingId);
    return this.toListingDto(record);
  }

  async createListing(
    actor: ListingActor,
    input: CreateListingInput,
  ): Promise<ListingDto> {
    ListingPolicy.assertActorAccess(actor, { requireVerified: true });
    ListingPolicy.assertPublishRequirements({
      conditionDescription: input.conditionDescription,
      price: input.price,
      photoPaths: input.photoPaths,
      photoDeclaration: input.photoDeclaration,
    });

    const { verifiedPaths, verifiedUrls } = await this.verifyListingPhotos(
      actor.userId,
      input.photoPaths,
    );
    const created = await this.deps.repository.createListing(actor.userId, {
      ...input,
      photoPaths: verifiedPaths,
    });
    return this.toListingDto(created, verifiedUrls);
  }

  async editListing(
    actor: ListingActor,
    listingId: string,
    input: EditListingInput,
  ): Promise<ListingDto> {
    ListingPolicy.assertActorAccess(actor, { requireVerified: false });

    const existing = await this.requireOwnedListing(actor.userId, listingId);
    ListingPolicy.assertAllowedAction("EDIT", existing.status);

    this.assertValidEditInput(input, existing);

    if (input.photoPaths !== undefined) {
      const { verifiedPaths, verifiedUrls } = await this.verifyListingPhotos(
        actor.userId,
        input.photoPaths,
      );
      const updated = await this.deps.repository.editListing(
        actor.userId,
        listingId,
        {
          ...input,
          photoPaths: verifiedPaths,
        },
      );
      return this.toListingDto(updated, verifiedUrls);
    }

    const updated = await this.deps.repository.editListing(
      actor.userId,
      listingId,
      input,
    );
    return this.toListingDto(updated);
  }

  private assertValidEditInput(
    input: EditListingInput,
    existing: ListingRecord,
  ) {
    const hasUpdatableField =
      input.conditionDescription !== undefined ||
      input.price !== undefined ||
      input.photoPaths !== undefined;

    if (!hasUpdatableField) {
      throw createListingError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        "至少須提供一項可更新欄位（書況、價格或照片）",
      );
    }

    if (input.photoPaths !== undefined && input.photoDeclaration !== true) {
      throw createListingError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        "替換實拍照片時須勾選實拍聲明",
      );
    }

    if (
      input.photoPaths === undefined &&
      input.photoDeclaration !== undefined
    ) {
      throw createListingError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        "未替換照片時不可提供實拍聲明",
      );
    }

    ListingPolicy.assertPublishRequirements({
      conditionDescription:
        input.conditionDescription ?? existing.conditionDescription,
      price: input.price ?? existing.price,
      photoPaths: input.photoPaths ?? existing.photoPaths,
      photoDeclaration:
        input.photoPaths !== undefined
          ? input.photoDeclaration === true
          : existing.photoDeclaration,
    });
  }

  async delistListing(
    actor: ListingActor,
    listingId: string,
  ): Promise<ListingDto> {
    ListingPolicy.assertActorAccess(actor, { requireVerified: false });

    const existing = await this.requireOwnedListing(actor.userId, listingId);
    ListingPolicy.assertAllowedAction("DELIST", existing.status);

    const updated = await this.deps.repository.delistListing(
      actor.userId,
      listingId,
    );
    return this.toListingDto(updated);
  }

  async relistListing(
    actor: ListingActor,
    listingId: string,
    input: RelistListingInput,
  ): Promise<ListingDto> {
    ListingPolicy.assertActorAccess(actor, { requireVerified: true });

    const existing = await this.requireOwnedListing(actor.userId, listingId);
    ListingPolicy.assertAllowedAction("RELIST", existing.status);

    if (input.inStockConfirmed !== true) {
      throw createListingError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        "須確認仍持有該實體書",
      );
    }

    ListingPolicy.assertPublishRequirements({
      conditionDescription: input.conditionDescription,
      price: input.price,
      photoPaths: input.photoPaths,
      photoDeclaration: input.photoDeclaration,
    });

    const { verifiedPaths, verifiedUrls } = await this.verifyListingPhotos(
      actor.userId,
      input.photoPaths,
    );
    const updated = await this.deps.repository.relistListing(
      actor.userId,
      listingId,
      {
        ...input,
        photoPaths: verifiedPaths,
      },
    );
    return this.toListingDto(updated, verifiedUrls);
  }

  async countListingsBySeller(
    actor: AuthContext,
    sellerId: string,
  ): Promise<number> {
    ListingPolicy.assertActorAccess(actor, { requireVerified: false });

    if (actor.userId !== sellerId && actor.role !== "ADMIN") {
      throw createListingError(
        403,
        ERROR_CODES.FORBIDDEN,
        "無權查看其他使用者的刊登數量",
      );
    }

    return this.deps.repository.countListingsBySeller(sellerId);
  }

  async listListingsForAdmin(
    actor: AuthContext,
    page: PageQuery,
  ): Promise<Page<AdminListingSummary>> {
    this.assertActiveAdmin(actor);
    return this.deps.repository.listListingsForAdmin(page);
  }

  async getListingForAdmin(
    actor: AuthContext,
    listingId: string,
  ): Promise<AdminListingDetail> {
    this.assertActiveAdmin(actor);

    const record = await this.deps.repository.findListingForAdmin(listingId);
    if (!record) {
      throw createListingError(404, ERROR_CODES.NOT_FOUND, "找不到刊登");
    }

    return {
      id: record.id,
      bookId: record.book.id,
      title: record.book.title,
      sellerId: record.sellerId,
      price: record.price,
      status: record.status,
      createdAt: record.createdAt,
      book: record.book,
      conditionDescription: record.conditionDescription,
      photoDeclaration: record.photoDeclaration,
      photoUrls: record.photoPaths.map((path) =>
        this.deps.buildPublicPhotoUrl(path),
      ),
      updatedAt: record.updatedAt,
    };
  }

  async forceDelistForAdmin(
    actor: AuthContext,
    listingId: string,
  ): Promise<void> {
    this.assertActiveAdmin(actor);
    await this.deps.repository.forceDelistForAdmin(actor.userId, listingId);
  }

  private assertActiveAdmin(actor: AuthContext): void {
    ListingPolicy.assertActorAccess(actor, { requireVerified: false });
    if (actor.role !== "ADMIN") {
      throw createListingError(403, ERROR_CODES.FORBIDDEN, "僅限管理員存取");
    }
  }

  private async requireOwnedListing(
    actorId: string,
    listingId: string,
  ): Promise<ListingRecord> {
    const record = await this.deps.repository.findOwnedListing(
      actorId,
      listingId,
    );
    if (!record) {
      throw createListingError(404, ERROR_CODES.NOT_FOUND, "找不到刊登");
    }
    ListingPolicy.assertOwner(actorId, record.sellerId);
    return record;
  }

  private async verifyListingPhotos(
    actorId: string,
    paths: string[],
  ): Promise<{ verifiedPaths: string[]; verifiedUrls: Map<string, string> }> {
    const verifiedRefs = await this.deps.imageUploadService.verifyOwnedImages({
      actorId,
      purpose: "listing_photo",
      paths,
    });

    return {
      verifiedPaths: verifiedRefs.map((ref) => ref.path),
      verifiedUrls: new Map(
        verifiedRefs.map((ref) => [
          ref.path,
          ref.publicUrl ?? this.deps.buildPublicPhotoUrl(ref.path),
        ]),
      ),
    };
  }

  private toListingDto(
    record: ListingRecord,
    verifiedUrls?: Map<string, string>,
  ): ListingDto {
    return {
      id: record.id,
      book: record.book,
      price: record.price,
      conditionDescription: record.conditionDescription,
      status: record.status,
      photoDeclaration: record.photoDeclaration,
      photos: record.photoPaths.map((path) => ({
        path,
        url: verifiedUrls?.get(path) ?? this.deps.buildPublicPhotoUrl(path),
      })),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}

export function createListingService(
  deps: ListingServiceDependencies,
): ListingService {
  return new ListingService(deps);
}
