import { Injectable } from '@nestjs/common';
import { type LanguageCode, type ProductVariant, type RequestContext, ProductVariantService } from '@vendure/core';

const nameIn = ({ translations }: ProductVariant, language: LanguageCode): string | null =>
  (translations.find(({ languageCode }) => languageCode === language) ?? translations[0])?.name ?? null;

@Injectable()
export class VariantNamesReader {
  constructor(private readonly variants: ProductVariantService) {}

  async of(ctx: RequestContext, variantIds: readonly string[]): Promise<(variantId: string) => string | null> {
    const variants = await this.variants.findByIds(ctx, [...new Set(variantIds)]);
    const names = new Map(
      variants.map((variant) => [String(variant.id), nameIn(variant, ctx.channel.defaultLanguageCode)]),
    );
    return (variantId) => names.get(variantId) ?? null;
  }
}
