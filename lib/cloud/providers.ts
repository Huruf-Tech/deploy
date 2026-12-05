import { registerCloudProvider } from "@/lib/cloud/provider.ts";
import { AwsProvider } from "@/lib/cloud/aws/aws.ts";

// Every cloud Huruf Deploy speaks (PLAN §33.2); a new one is a class and a line here.
registerCloudProvider("aws", new AwsProvider());
