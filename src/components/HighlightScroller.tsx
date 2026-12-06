"use client";

import { useEffect } from "react";

/** 打开原文页时滚动到出处段落 */
export function HighlightScroller() {
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "center" });
  }, []);
  return null;
}
