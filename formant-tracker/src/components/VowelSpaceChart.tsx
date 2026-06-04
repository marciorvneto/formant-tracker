// src/components/VowelSpaceChart.tsx
import React, { useRef, useEffect } from "react";
import * as d3 from "d3";

interface VowelSpaceProps {
  userF1?: number | null;
  userF2?: number | null;
  targetF1: number;
  targetF2: number;
  targetVowel: string;
}

export const VowelSpaceChart: React.FC<VowelSpaceProps> = ({
  userF1,
  userF2,
  targetF1,
  targetF2,
  targetVowel,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const width = 500;
    const height = 500;
    const margin = { top: 40, right: 40, bottom: 50, left: 50 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove(); // Clear previous renders for strict updates

    const g = svg
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    // Lobanov Z-scores standard domain [-3.5, 3.5] for padding.
    // Crucial: Reverse domains to satisfy the standard linguistic Vowel Space Chart.
    const xScale = d3
      .scaleLinear()
      .domain([3.5, -3.5]) // F2 reversed
      .range([0, innerWidth]);

    const yScale = d3
      .scaleLinear()
      .domain([3.5, -3.5]) // F1 reversed
      .range([0, innerHeight]);

    // Render Axes
    g.append("g")
      .attr("transform", `translate(0,${innerHeight / 2})`)
      .call(d3.axisBottom(xScale).ticks(7))
      .attr("opacity", 0.4);

    g.append("g")
      .attr("transform", `translate(${innerWidth / 2},0)`)
      .call(d3.axisLeft(yScale).ticks(7))
      .attr("opacity", 0.4);

    // Axis Labels
    g.append("text")
      .attr("x", innerWidth / 2)
      .attr("y", innerHeight + 35)
      .attr("text-anchor", "middle")
      .text("F2 (Normalized) - Front/Back");

    g.append("text")
      .attr("transform", "rotate(-90)")
      .attr("x", -innerHeight / 2)
      .attr("y", -35)
      .attr("text-anchor", "middle")
      .text("F1 (Normalized) - Close/Open");

    // Plot Target Centroid
    g.append("circle")
      .attr("cx", xScale(targetF2))
      .attr("cy", yScale(targetF1))
      .attr("r", 10)
      .attr("fill", "none")
      .attr("stroke", "#2563eb")
      .attr("stroke-width", 2);

    g.append("text")
      .attr("x", xScale(targetF2) + 15)
      .attr("y", yScale(targetF1) + 5)
      .attr("fill", "#2563eb")
      .style("font-weight", "bold")
      .text(`/${targetVowel}/ Target`);

    // Plot User Attempt & Euclidean Vector
    if (userF1 != null && userF2 != null) {
      // Connect attempt to target (Visualizing the L2 Norm)
      g.append("line")
        .attr("x1", xScale(userF2))
        .attr("y1", yScale(userF1))
        .attr("x2", xScale(targetF2))
        .attr("y2", yScale(targetF1))
        .attr("stroke", "#dc2626")
        .attr("stroke-dasharray", "4")
        .attr("stroke-width", 1.5)
        .attr("opacity", 0.6);

      g.append("circle")
        .attr("cx", xScale(userF2))
        .attr("cy", yScale(userF1))
        .attr("r", 8)
        .attr("fill", "#dc2626");

      g.append("text")
        .attr("x", xScale(userF2) + 15)
        .attr("y", yScale(userF1) + 5)
        .attr("fill", "#dc2626")
        .style("font-weight", "bold")
        .text("You");
    }
  }, [userF1, userF2, targetF1, targetF2, targetVowel]);

  return (
    <div className="flex justify-center p-4">
      <svg
        ref={svgRef}
        width={500}
        height={500}
        className="bg-slate-50 border border-slate-200 shadow-sm rounded-md"
      />
    </div>
  );
};
