import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";

import { Loading } from "@/src/components/ui";
import { storage } from "@/src/utils/storage";

export default function Index() {
  const params = useLocalSearchParams();
  const [seen, setSeen] = useState<boolean | null>(null);

  useEffect(() => {
    storage.getItem("onboarded", false).then((v) => setSeen(!!v));
  }, []);

  if (seen === null) return <Loading />;
  return <Redirect href={seen ? { pathname: "/(tabs)", params } : "/onboarding"} />;
}
