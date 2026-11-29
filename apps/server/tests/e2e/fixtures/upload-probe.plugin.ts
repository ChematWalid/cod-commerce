import { Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Permission, PluginCommonModule, VendurePlugin } from '@vendure/core';
import gql from 'graphql-tag';

/** How many times the probe's upload resolver ran; the CSRF test reads it to prove a refused request never got there. */
export const uploadProbeCalls = { count: 0 };

/** The probe's multipart mutation: it takes one file and only counts the call. */
export const UPLOAD_PROBE_MUTATION = 'mutation UploadProbe($file: Upload!) { e2eUploadProbe(file: $file) }';

/** Counts calls of the probe mutation; public so the test needs no session. */
@Resolver()
export class UploadProbeResolver {
  @Mutation()
  @Allow(Permission.Public)
  e2eUploadProbe(): number {
    uploadProbeCalls.count += 1;
    return uploadProbeCalls.count;
  }
}

/** An Admin API mutation that takes a GraphQL multipart file, for `csrf-prevention.e2e.test.ts` (#312). */
@VendurePlugin({
  imports: [PluginCommonModule],
  adminApiExtensions: {
    schema: gql`
      extend type Mutation {
        e2eUploadProbe(file: Upload!): Int!
      }
    `,
    resolvers: [UploadProbeResolver],
  },
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Vendure plugin is configured by its decorator
export class UploadProbePlugin {}
