import { createRequire } from 'node:module';
import { STOREFRONT_LIST_MAX_TAKE } from '@cod/shared';
import { GraphQLTypesLoader } from '@nestjs/graphql';
import {
  buildSchemaFromVendureConfig,
  defaultConfig,
  getFinalVendureSchema,
  VENDURE_SHOP_API_TYPE_PATHS,
} from '@vendure/core';
import { defaultVendureComplexityEstimator } from '@vendure/harden-plugin';
import gql from 'graphql-tag';
import { beforeAll, describe, expect, it } from 'vitest';
import { HARDEN_MAX_QUERY_COMPLEXITY } from '../../src/config/api-hardening.config';

type Schema = Parameters<typeof buildSchemaFromVendureConfig>[0];
type Document = ReturnType<typeof gql>;
type Estimator = ReturnType<typeof defaultVendureComplexityEstimator>;
interface ComplexityLibrary {
  getComplexity: (options: { schema: Schema; query: Document; estimators: Estimator[] }) => number;
  simpleEstimator: (options: { defaultComplexity: number }) => Estimator;
}

// The estimator library is not a dependency of the server: load the very copy the harden plugin runs.
const hardenRequire = createRequire(require.resolve('@vendure/harden-plugin'));
const { getComplexity, simpleEstimator } = hardenRequire('graphql-query-complexity') as ComplexityLibrary;

/** The Shop API's largest page: Vendure's default `shopListQueryLimit`, which no `take` can exceed. */
const SHOP_LIST_QUERY_LIMIT = 100;

/**
 * The Shop API documents this repo sends (session and account flows), and the Shop API reading of the storefront's
 * list pages at their largest take. The storefront itself reads the catalog through `/store` REST routes, so these
 * list documents are what a client of the internal-only Shop API would send for the same page.
 */
const REAL_SHOP_DOCUMENTS: Record<string, Document> = {
  activeChannel: gql`
    {
      activeChannel {
        code
      }
    }
  `,
  // Variables inlined: the score does not depend on them, and `getComplexity` refuses a missing one.
  login: gql`
    mutation {
      login(username: "buyer@example.test", password: "synthetic") {
        __typename
      }
    }
  `,
  logout: gql`
    mutation {
      logout {
        success
      }
    }
  `,
  createCustomer: gql`
    mutation {
      createCustomer(
        input: { emailAddress: "buyer@example.test", firstName: "A", lastName: "B" }
        password: "synthetic"
      ) {
        ... on Customer {
          id
        }
      }
    }
  `,
  productListPage: gql`{
    products(options: { take: ${STOREFRONT_LIST_MAX_TAKE}, sort: { createdAt: DESC } }) {
      totalItems
      items { id slug name featuredAsset { preview } variants { id price stockLevel } }
    }
  }`,
  searchPage: gql`{
    search(input: { term: "shoe", take: ${STOREFRONT_LIST_MAX_TAKE}, groupByProduct: true }) {
      totalItems
      items { productId slug productName productAsset { preview } priceWithTax { ... on PriceRange { min max } } inStock }
    }
  }`,
  collectionPage: gql`{
    collection(slug: "shoes") {
      id name slug
      productVariants(options: { take: ${STOREFRONT_LIST_MAX_TAKE} }) {
        totalItems
        items { id price stockLevel product { id slug name featuredAsset { preview } } }
      }
    }
  }`,
};

/** Nested pages at the Shop API's largest take: what a scraper or attacker sends, not any client of ours. */
const ABUSIVE_SHOP_DOCUMENTS: Record<string, Document> = {
  onePageOfVariantsPerProduct: gql`{
    products(options: { take: ${SHOP_LIST_QUERY_LIMIT} }) { items {
      collections { productVariants(options: { take: ${SHOP_LIST_QUERY_LIMIT} }) { items { id name } } }
    } }
  }`,
  threeNestedLevels: gql`{
    products(options: { take: ${SHOP_LIST_QUERY_LIMIT} }) { items {
      collections { productVariants(options: { take: ${SHOP_LIST_QUERY_LIMIT} }) { items {
        product { collections { productVariants(options: { take: ${SHOP_LIST_QUERY_LIMIT} }) { items { id name } } } }
      } } }
    } }
  }`,
};

describe('the Shop API query complexity limit (#208)', () => {
  let shopSchema: Schema;
  /** The score `HardenPlugin` computes, with its default estimators. */
  const complexityOf = (query: Document): number =>
    getComplexity({
      schema: shopSchema,
      query,
      estimators: [defaultVendureComplexityEstimator({}, false), simpleEstimator({ defaultComplexity: 1 })],
    });

  beforeAll(async () => {
    shopSchema = await getFinalVendureSchema({
      config: defaultConfig,
      typePaths: VENDURE_SHOP_API_TYPE_PATHS,
      typesLoader: new GraphQLTypesLoader(),
      apiType: 'shop',
    });
  });

  it.each(Object.keys(REAL_SHOP_DOCUMENTS))(
    'lets the real %s document through with half the limit to spare',
    (name) => {
      const complexity = complexityOf(REAL_SHOP_DOCUMENTS[name] as Document);

      expect(complexity).toBeLessThanOrEqual(HARDEN_MAX_QUERY_COMPLEXITY / 2);
    },
  );

  it('is no looser than 2.5 times the heaviest real document', () => {
    const heaviest = Math.max(...Object.values(REAL_SHOP_DOCUMENTS).map(complexityOf));

    expect(HARDEN_MAX_QUERY_COMPLEXITY).toBeLessThanOrEqual(2.5 * heaviest);
  });

  it.each(Object.keys(ABUSIVE_SHOP_DOCUMENTS))('refuses the abusive %s document', (name) => {
    const complexity = complexityOf(ABUSIVE_SHOP_DOCUMENTS[name] as Document);

    expect(complexity).toBeGreaterThanOrEqual(HARDEN_MAX_QUERY_COMPLEXITY);
  });
});
