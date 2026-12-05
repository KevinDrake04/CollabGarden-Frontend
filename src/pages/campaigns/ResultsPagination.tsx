import { Pagination } from "@heroui/react";

export function ResultsPagination({
  page,
  pages,
  onPage,
  label = "Results pages",
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  label?: string;
}) {
  if (pages <= 1) return null;
  return (
    <Pagination aria-label={label} className="mt-5">
      <Pagination.Summary>{`Page ${page} of ${pages}`}</Pagination.Summary>
      <Pagination.Content>
        <Pagination.Item>
          <Pagination.Previous
            isDisabled={page <= 1}
            aria-label={page > 1 ? `Previous page, page ${page - 1}` : "Previous page"}
            onPress={() => onPage(page - 1)}
          >
            <Pagination.PreviousIcon />
            <span>Previous</span>
          </Pagination.Previous>
        </Pagination.Item>
        <Pagination.Item>
          <Pagination.Next
            isDisabled={page >= pages}
            aria-label={page < pages ? `Next page, page ${page + 1}` : "Next page"}
            onPress={() => onPage(page + 1)}
          >
            <span>Next</span>
            <Pagination.NextIcon />
          </Pagination.Next>
        </Pagination.Item>
      </Pagination.Content>
    </Pagination>
  );
}
