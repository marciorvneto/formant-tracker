import React, { useRef, useEffect } from "react";
import * as d3 from "d3";
import type { VowelTarget } from "../api/api";

interface VowelSpaceProps {
  userF1?: number | null;
  userF2?: number | null;
  targetF1: number;
  targetF2: number;
  targetVowel: string;
  allTargets?: VowelTarget[];
  userTrail?: { f1: number; f2: number }[];
  showTargetZone?: boolean;
  zoneRadius?: number;
  userDotMuted?: boolean;
}

export const VowelSpaceChart: React.FC<VowelSpaceProps> = ({
  userF1,
  userF2,
  targetF1,
  targetF2,
  targetVowel,
  allTargets = [],
  userTrail = [],
  showTargetZone = false,
  zoneRadius = 0.35,
  userDotMuted = false,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const width = 480;
    const height = 400;
    const margin = { top: 32, right: 32, bottom: 44, left: 44 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const allPoints = [
      ...allTargets.map((t) => ({ f1: t.norm_f1, f2: t.norm_f2 })),
      { f1: targetF1, f2: targetF2 },
    ];
    if (userF1 != null && userF2 != null) {
      allPoints.push({ f1: userF1, f2: userF2 });
    }
    userTrail.forEach((p) => allPoints.push(p));

    const f1Extent = d3.extent(allPoints, (d) => d.f1) as [number, number];
    const f2Extent = d3.extent(allPoints, (d) => d.f2) as [number, number];
    const pad = 0.5;
    const xDomain: [number, number] = [
      (f2Extent[1] ?? 2) + pad,
      (f2Extent[0] ?? -2) - pad,
    ];
    const yDomain: [number, number] = [
      (f1Extent[1] ?? 2) + pad,
      (f1Extent[0] ?? -2) - pad,
    ];

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const g = svg
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const xScale = d3.scaleLinear().domain(xDomain).range([0, innerWidth]);
    const yScale = d3.scaleLinear().domain(yDomain).range([0, innerHeight]);

    g.append("rect")
      .attr("width", innerWidth)
      .attr("height", innerHeight)
      .attr("fill", "#f8fafc")
      .attr("rx", 8);

    g.append("g")
      .attr("transform", `translate(0,${innerHeight})`)
      .call(
        d3
          .axisBottom(xScale)
          .ticks(5)
          .tickSize(-innerHeight)
          .tickFormat(() => ""),
      )
      .call((sel) => sel.select(".domain").remove())
      .call((sel) => sel.selectAll("line").attr("stroke", "#e2e8f0"));

    g.append("g")
      .call(
        d3
          .axisLeft(yScale)
          .ticks(5)
          .tickSize(-innerWidth)
          .tickFormat(() => ""),
      )
      .call((sel) => sel.select(".domain").remove())
      .call((sel) => sel.selectAll("line").attr("stroke", "#e2e8f0"));

    g.append("text")
      .attr("x", innerWidth / 2)
      .attr("y", innerHeight + 32)
      .attr("text-anchor", "middle")
      .attr("fill", "#94a3b8")
      .attr("font-size", 11)
      .attr("font-family", "DM Sans, sans-serif")
      .text("F2 — front ← → back");

    g.append("text")
      .attr("transform", "rotate(-90)")
      .attr("x", -innerHeight / 2)
      .attr("y", -28)
      .attr("text-anchor", "middle")
      .attr("fill", "#94a3b8")
      .attr("font-size", 11)
      .attr("font-family", "DM Sans, sans-serif")
      .text("F1 — open ↑ ↓ close");

    if (showTargetZone) {
      const zonePx = Math.abs(xScale(targetF2 + zoneRadius) - xScale(targetF2));
      g.append("circle")
        .attr("cx", xScale(targetF2))
        .attr("cy", yScale(targetF1))
        .attr("r", zonePx)
        .attr("fill", "#22c55e")
        .attr("fill-opacity", 0.15)
        .attr("stroke", "#22c55e")
        .attr("stroke-width", 1.5)
        .attr("stroke-dasharray", "4 3")
        .attr("stroke-opacity", 0.5);
    }

    userTrail.forEach((p, i) => {
      g.append("circle")
        .attr("cx", xScale(p.f2))
        .attr("cy", yScale(p.f1))
        .attr("r", 4)
        .attr("fill", "#fda4af")
        .attr("opacity", 0.15 + (i / userTrail.length) * 0.25);
    });

    allTargets.forEach((t) => {
      const isActive = t.ipa === targetVowel;
      g.append("circle")
        .attr("cx", xScale(t.norm_f2))
        .attr("cy", yScale(t.norm_f1))
        .attr("r", isActive ? 10 : 5)
        .attr("fill", isActive ? "#eef2ff" : "#f1f5f9")
        .attr("stroke", isActive ? "#4f46e5" : "#cbd5e1")
        .attr("stroke-width", isActive ? 2 : 1);

      if (isActive || allTargets.length <= 6) {
        g.append("text")
          .attr("x", xScale(t.norm_f2) + (isActive ? 14 : 8))
          .attr("y", yScale(t.norm_f1) + 4)
          .attr("fill", isActive ? "#4f46e5" : "#94a3b8")
          .attr("font-size", isActive ? 12 : 10)
          .attr("font-weight", isActive ? 600 : 400)
          .attr("font-family", "DM Sans, sans-serif")
          .text(`/${t.ipa}/`);
      }
    });

    if (userF1 != null && userF2 != null) {
      g.append("line")
        .attr("x1", xScale(userF2))
        .attr("y1", yScale(userF1))
        .attr("x2", xScale(targetF2))
        .attr("y2", yScale(targetF1))
        .attr("stroke", "#f43f5e")
        .attr("stroke-dasharray", "5 4")
        .attr("stroke-width", 2)
        .attr("opacity", 0.5);

      g.append("circle")
        .attr("cx", xScale(userF2))
        .attr("cy", yScale(userF1))
        .attr("r", userDotMuted ? 7 : 9)
        .attr("fill", userDotMuted ? "#fb7185" : "#f43f5e")
        .attr("fill-opacity", userDotMuted ? 0.45 : 1)
        .attr("stroke", "#fff")
        .attr("stroke-width", 2);

      g.append("text")
        .attr("x", xScale(userF2) + 14)
        .attr("y", yScale(userF1) + 4)
        .attr("fill", "#e11d48")
        .attr("font-weight", 700)
        .attr("font-size", 12)
        .attr("font-family", "DM Sans, sans-serif")
        .text("You");
    }
  }, [
    userF1,
    userF2,
    targetF1,
    targetF2,
    targetVowel,
    allTargets,
    userTrail,
    showTargetZone,
    zoneRadius,
    userDotMuted,
  ]);

  return (
    <div className="flex justify-center">
      <svg
        ref={svgRef}
        width={480}
        height={400}
        className="max-w-full h-auto rounded-xl border border-slate-100 shadow-inner bg-white"
      />
    </div>
  );
};